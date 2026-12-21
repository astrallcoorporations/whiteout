import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadStowKitPack } from './loadStowKitPack';
import type { Outfit } from './models';

/** The model is slightly enlarged so skiers read well from the chase camera. */
export const SKIN_SCALE = 1.12;

export type Point = 'hip' | 'chest' | 'head' | 'shL' | 'shR' | 'elL' | 'elR' | 'haL' | 'haR' | 'hpL' | 'hpR' | 'knL' | 'knR' | 'anL' | 'anR';
type Points = Record<Point, THREE.Vector3>;

let template: Promise<THREE.Group> | null = null;

/** Decode the skier once. Everyone on the hill wears a clone of it. */
export function loadSkin(): Promise<THREE.Group> {
  template ??= loadStowKitPack('skier')
    .then((pack) => pack.loadSkinnedMesh('char1'))
    .then(restoreScale);
  return template;
}

/**
 * The source rig carries a 0.01 armature scale that packing applies twice to the mesh and once to the
 * hips, leaving a full-size skeleton with a microscopic body. Bring the mesh back to the skeleton.
 */
function restoreScale(source: THREE.Group): THREE.Group {
  source.updateMatrixWorld(true);
  source.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    if (box.max.y - box.min.y < 0.1) {
      const hips = mesh.skeleton.bones[0]!.position;
      mesh.geometry.scale(1e4, 1e4, 1e4);
      mesh.geometry.translate(hips.x * -99, hips.y * -99, hips.z * -99);
    }
    mesh.skeleton.calculateInverses();
  });
  return source;
}

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const m1 = new THREE.Matrix4();

interface Rest {
  bone: THREE.Bone;
  quat: THREE.Quaternion; // orientation in skier space at rest
  dir: THREE.Vector3; // toward the next joint at rest
}

/** Red jacket and blue helmet are the source colours. Swap them per racer in the shader. */
export function outfitMaterial(source: THREE.Material, outfit: Outfit | null): THREE.MeshStandardMaterial {
  const map = (source as THREE.MeshStandardMaterial).map ?? null;
  if (map) map.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.62 });
  if (!outfit) return mat;
  const jacket = new THREE.Color(outfit.jacket);
  const trim = new THREE.Color(outfit.trim);
  const eyes = { value: 0 };
  const pattern = { value: outfit.pattern ?? 0 };
  mat.userData['eyes'] = eyes;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uEyes'] = eyes;
    shader.uniforms['uPattern'] = pattern;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float limb;\nvarying float vLimb;\nvarying vec3 vCloth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLimb = limb;\nvCloth = position;');
    shader.uniforms['uJacket'] = { value: jacket };
    shader.uniforms['uTrim'] = { value: trim };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uJacket;\nuniform vec3 uTrim;\nuniform float uEyes;\nuniform float uPattern;\nvarying float vLimb;\nvarying vec3 vCloth;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Looking out of this head: keep the legs, drop the chest you would be looking through. Skier adds clean sleeves.
        if (uEyes > 0.5 && vLimb < 0.6) discard;
        {
          vec3 c = diffuseColor.rgb;
          float red = smoothstep(0.06, 0.2, c.r - max(c.g, c.b) * 1.35) * (1.0 - smoothstep(0.13, 0.24, c.g / max(c.r, 0.01)));
          float blue = smoothstep(0.03, 0.14, c.b - c.r * 1.5);
          // Printed cloth: the second colour laid over the jacket in one of a few designs.
          vec3 q = vCloth * 1.0;
          float print = 0.0;
          if (uPattern > 0.5) {
            float w = fwidth(q.y) * 1.2 + 1e-5;
            if (uPattern < 1.5) { float v = fract(q.y * 7.0); print = smoothstep(0.62 - w * 7.0, 0.62, v) * (1.0 - smoothstep(0.98, 1.0, v)); }
            else if (uPattern < 2.5) { float v = fract((q.y + abs(q.x) * 0.9) * 5.0); print = smoothstep(0.5 - w * 5.0, 0.5, v); }
            else if (uPattern < 3.5) { float v = sin(q.x * 21.0 + sin(q.y * 17.0) * 1.7) + sin(q.y * 23.0 + sin(q.z * 19.0 + q.x * 9.0) * 1.9); print = smoothstep(0.1, 0.2, v) * 0.75; }
            else print = smoothstep(-0.004, 0.004, q.x);
          }
          vec3 cloth = mix(uJacket, uPattern > 2.5 && uPattern < 3.5 ? uJacket * 0.35 : uTrim, print);
          diffuseColor.rgb = mix(c, cloth * (0.25 + c.r * 1.5), red);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * (0.15 + c.b * 1.7), blue * (1.0 - red));
        }`,
      );
  };
  mat.userData['wear'] = { jacket, trim, pattern };
  // Same program for every outfit; only the uniforms differ.
  mat.customProgramCacheKey = () => 'skier-outfit';
  return mat;
}

/**
 * Drives the rigged model from the joint positions in Skier, so riding, tricks and ragdoll all share
 * one skeleton. Each bone is swung from its rest direction onto the live one, starting from its
 * parent's rotation, which keeps twist natural.
 */
/** Give every vertex the share of it that moves with a leg: the part of this body you can see from inside it. */
function markLimbs(mesh: THREE.SkinnedMesh) {
  const geo = mesh.geometry;
  if (geo.getAttribute('limb')) return;
  const isLimb = mesh.skeleton.bones.map((b) => /Leg|Foot|Toe/.test(b.name));
  const index = geo.getAttribute('skinIndex');
  const weight = geo.getAttribute('skinWeight');
  const limb = new Float32Array(index.count);
  for (let i = 0; i < index.count; i++) {
    for (let k = 0; k < 4; k++) if (isLimb[index.getComponent(i, k)]) limb[i]! += weight.getComponent(i, k);
  }
  geo.setAttribute('limb', new THREE.BufferAttribute(limb, 1));
}

export class SkierSkin {
  private eyes: { value: number } | undefined;
  private skins: THREE.Material[] = [];
  readonly root = new THREE.Group();
  private rest = new Map<string, Rest>();
  private world = new Map<string, THREE.Quaternion>();

  constructor(source: THREE.Group, outfit: Outfit | null) {
    const body = clone(source);
    body.updateMatrixWorld(true);
    body.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const from = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
      markLimbs(mesh);
      mesh.material = outfitMaterial(from, outfit);
      this.skins.push(mesh.material);
      this.eyes = mesh.material.userData['eyes'] as { value: number } | undefined;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    });
    // The model looks down +Z; skiers look down -Z.
    this.root.rotation.y = Math.PI;
    this.root.scale.setScalar(SKIN_SCALE);
    this.root.add(body);
    this.root.updateMatrixWorld(true);

    const next: Record<string, string> = {
      Hips: 'Spine',
      Spine02: 'Spine',
      Spine01: 'Spine',
      Spine: 'neck',
      neck: 'Head',
      Head: 'head_end',
      LeftArm: 'LeftForeArm',
      LeftForeArm: 'LeftHand',
      RightArm: 'RightForeArm',
      RightForeArm: 'RightHand',
      LeftUpLeg: 'LeftLeg',
      LeftLeg: 'LeftFoot',
      RightUpLeg: 'RightLeg',
      RightLeg: 'RightFoot',
    };
    this.root.traverse((o) => {
      const bone = o as THREE.Bone;
      if (!bone.isBone) return;
      const quat = new THREE.Quaternion();
      bone.matrixWorld.decompose(v1, quat, v2);
      const target = next[bone.name] ? this.root.getObjectByName(next[bone.name]!) : undefined;
      const dir = target ? target.getWorldPosition(v3).clone().sub(bone.getWorldPosition(v1)).normalize() : UP.clone();
      this.rest.set(bone.name, { bone, quat, dir });
      this.world.set(bone.name, new THREE.Quaternion());
    });
    // The head is tipped back a little at rest. Treat straight up as neutral.
    for (const n of ['Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head']) this.rest.get(n)?.dir.copy(UP);
    this.hideHands();
  }

  /** The model's open hands are swapped for gloves that hold the poles. */
  private hideHands() {
    for (const n of ['LeftHand', 'RightHand']) this.rest.get(n)?.bone.scale.setScalar(0.001);
  }

  private crownBones: [THREE.Object3D, THREE.Object3D] | null | undefined;

  /** The top of this model's own head, and which way is up out of it, in world space. False if the rig has no head. */
  crown(top: THREE.Vector3, up: THREE.Vector3): boolean {
    if (this.crownBones === undefined) {
      const head = this.root.getObjectByName('Head');
      const end = this.root.getObjectByName('head_end');
      this.crownBones = head && end ? [head, end] : null;
    }
    if (!this.crownBones) return false;
    this.crownBones[1].getWorldPosition(top);
    this.crownBones[0].getWorldPosition(up);
    up.subVectors(top, up).normalize();
    return true;
  }

  hideHead(hidden: boolean) {
    // Seen from inside, a cut-open body is a horror show. Skier draws clean arms and legs instead, and this one only casts the shadow.
    if (this.eyes) this.eyes.value = 0;
    for (const m of this.skins) m.colorWrite = m.depthWrite = !hidden;
  }

  /** `feet` gives each ski's orientation, or null when the skis have come off. */
  update(j: Points, look: THREE.Vector3, feet: [THREE.Quaternion, THREE.Quaternion] | null) {
    const right = v1.copy(j.hpR).sub(j.hpL);
    const spine = v2.copy(j.chest).sub(j.hip).normalize();
    const pelvis = frame(spine, right, new THREE.Quaternion());
    const ribs = frame(spine, v3.copy(j.shR).sub(j.shL), new THREE.Quaternion());

    const hips = this.rest.get('Hips')!;
    const parent = hips.bone.parent!;
    // Place the hips. `root` sits directly in skier space, so its own matrix is all we need.
    m1.copy(this.root.matrix);
    for (let p: THREE.Object3D | null = parent; p && p !== this.root; p = p.parent) m1.multiply(p.matrix);
    hips.bone.position.copy(j.hip).applyMatrix4(m1.clone().invert());

    this.turn('Hips', pelvis);
    this.turn('Spine02', q1.copy(pelvis).slerp(ribs, 0.35));
    this.turn('Spine01', q1.copy(pelvis).slerp(ribs, 0.7));
    this.turn('Spine', ribs);
    this.follow('LeftShoulder', 'Spine');
    this.follow('RightShoulder', 'Spine');
    const head = frame(look, v3.copy(j.shR).sub(j.shL), new THREE.Quaternion());
    this.turn('neck', q1.copy(ribs).slerp(head, 0.5));
    this.turn('Head', head);

    this.aim('LeftArm', 'Spine', v3.copy(j.elL).sub(j.shL));
    this.aim('LeftForeArm', 'LeftArm', v3.copy(j.haL).sub(j.elL));
    this.follow('LeftHand', 'LeftForeArm');
    this.aim('RightArm', 'Spine', v3.copy(j.elR).sub(j.shR));
    this.aim('RightForeArm', 'RightArm', v3.copy(j.haR).sub(j.elR));
    this.follow('RightHand', 'RightForeArm');

    this.aim('LeftUpLeg', 'Hips', v3.copy(j.knL).sub(j.hpL));
    this.aim('LeftLeg', 'LeftUpLeg', v3.copy(j.anL).sub(j.knL));
    this.aim('RightUpLeg', 'Hips', v3.copy(j.knR).sub(j.hpR));
    this.aim('RightLeg', 'RightUpLeg', v3.copy(j.anR).sub(j.knR));
    if (feet) {
      this.turn('LeftFoot', feet[0]);
      this.turn('RightFoot', feet[1]);
    } else {
      this.follow('LeftFoot', 'LeftLeg');
      this.follow('RightFoot', 'RightLeg');
    }
  }

  /** Rotation of a bone away from rest, in skier space. */
  private swing(name: string): THREE.Quaternion {
    return this.world.get(name)!;
  }

  /** Give a bone an absolute swing from rest. */
  private turn(name: string, swing: THREE.Quaternion) {
    const rest = this.rest.get(name);
    if (!rest) return;
    this.world.get(name)!.copy(swing);
    // local = inverse(parent orientation) * swing * rest orientation
    const parent = rest.bone.parent as THREE.Bone;
    const local = rest.bone.quaternion.copy(swing).multiply(rest.quat);
    const up = this.rest.get(parent.name);
    if (up && parent.isBone) local.premultiply(q2.copy(this.swing(parent.name)).multiply(up.quat).invert());
    else local.premultiply(this.base(parent).invert());
  }

  private base(o: THREE.Object3D): THREE.Quaternion {
    q2.identity();
    for (let p: THREE.Object3D | null = o; p; p = p === this.root ? null : p.parent) q2.premultiply(p.quaternion);
    return q2;
  }

  private follow(name: string, parent: string) {
    this.turn(name, q3.copy(this.swing(parent)));
  }

  private aim(name: string, parent: string, dir: THREE.Vector3) {
    const rest = this.rest.get(name);
    if (!rest) return;
    const carried = v2.copy(rest.dir).applyQuaternion(this.swing(parent));
    this.turn(name, q3.setFromUnitVectors(carried, dir.normalize()).multiply(this.swing(parent)));
  }
}

const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const fx = new THREE.Vector3();
const fy = new THREE.Vector3();
const fz = new THREE.Vector3();

/** Orientation whose up is `y` and whose right is as close to `right` as possible. */
function frame(y: THREE.Vector3, right: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  fy.copy(y).normalize();
  fx.copy(right).addScaledVector(fy, -right.dot(fy)).normalize();
  fz.crossVectors(fx, fy);
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fx, fy, fz));
}
