import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import sleighUrl from './assets/santa-sleigh.glb?url';
import { Reindeer, type Footfall } from './Reindeer';

/**
 * The reindeer sleigh: Santa's sleigh is a modelled mesh (src/assets/santa-sleigh.glb, cut out of the generated model,
 * which came with two little reindeer of its own, and turned to face -Z like the riders). The two reindeer pulling it
 * are built and animated in code (src/Reindeer.ts).
 *
 * `body` is the sleigh itself. `team` is the reindeer, the pole and the bars, hung off the front of the sleigh so it
 * can swing into the turns ahead of it. `lines` holds the traces and reins, laid fresh every frame between the three.
 */
export interface Sleigh {
  body: THREE.Group;
  team: THREE.Group;
  /** Traces and reins, in the rider's own space: they run between the sleigh, the team and the rider's hands. */
  lines: THREE.Group;
  /** Run the reindeer: `speed` in m/s, `air` 1 off the ground, `lean` -1..1 into the turn, `dip` the landing squash. */
  animate(dt: number, speed: number, air: number, lean?: number, dip?: number): void;
  /** Lay the traces from the girths to the sleigh, and the reins from the bits to the hands (rider space), or drop the reins. */
  rig(rider: THREE.Object3D, hands: [THREE.Vector3, THREE.Vector3] | null): void;
  /** Hooves that came down this frame, in world space. */
  steps(): Footfall[];
  /** Whole strides of the lead reindeer, for the bells. */
  strides(): number;
}

const RED = 0xb3122e;
const GOLD = 0xd9a63a;
const VELVET = 0x1d5c3a;
const DARK = 0x2a1a12;

const TEAM_Z = -1.3; // reindeer, from the hitch
const TEAM_X = 0.44;
const BAR_Y = 0.46; // the swingletree across the nose, where the traces hook on

/**
 * The modelled sleigh, fitted to the rider: 1.7 m long and 0.75 m wide, cushion 0.64 m off the snow, the backrest just
 * behind the hips. The baked model has its runners on y = 0 and its middle at x = z = 0.
 */
const MODEL_SCALE = 2;
const MODEL_SHIFT = -0.15;
/** How much higher the rider sits in the sleigh than on the sledge's cushion. */
export const SLEIGH_SEAT_LIFT = 0.34;
/** Where the rider's boots rest, on the floor of the footwell behind the dash. */
export const SLEIGH_FOOT = { y: 0.5, z: -0.42 };
/** The nose of the sleigh, where the team is hitched. */
export const SLEIGH_HITCH = -1.0;

let loaded: Promise<THREE.Object3D> | null = null;

/** Load the sleigh model once and share it between every sleigh in the scene. */
function loadModel(): Promise<THREE.Object3D> {
  loaded ??= new GLTFLoader().loadAsync(sleighUrl).then((gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // Lit like the rest of the mountain. Two-sided, since a generated mesh has the odd face turned the wrong way.
      const old = mesh.material as THREE.MeshStandardMaterial;
      const map = old.map ?? old.emissiveMap;
      if (map) {
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
      }
      mesh.material = new THREE.MeshStandardMaterial({
        map,
        roughness: 0.55,
        metalness: 0.15,
        side: THREE.DoubleSide,
        envMapIntensity: 0.8,
      });
      old.dispose();
    });
    model.scale.setScalar(MODEL_SCALE);
    model.position.set(0, 0, MODEL_SHIFT);
    return model;
  });
  return loaded;
}

const mat = (color: number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** One mesh per material out of many small parts, so the whole thing is a handful of draw calls. */
function merged(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const geo = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  for (const g of parts) g.dispose();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** A rod from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, radial = 6): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, radial, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  g.translate(x, y, z);
  return g;
}

function ball(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function buildBody(): THREE.Group {
  const body = new THREE.Group();
  const red: THREE.BufferGeometry[] = [];
  const gold: THREE.BufferGeometry[] = [];
  const velvet: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];

  // Side panels: a high back, a dip for climbing in, and a front that sweeps up into a curl.
  const profile = new THREE.Shape();
  // Drawn with x = -z, so it reads front to back once it is turned to run along the sleigh.
  profile.moveTo(-0.82, 0.15);
  profile.lineTo(-0.82, 0.86);
  profile.quadraticCurveTo(-0.6, 0.62, -0.25, 0.54);
  profile.lineTo(0.45, 0.52);
  profile.quadraticCurveTo(0.9, 0.56, 1.0, 0.78);
  profile.quadraticCurveTo(1.08, 0.66, 0.98, 0.56);
  profile.quadraticCurveTo(0.86, 0.3, 0.7, 0.15);
  profile.lineTo(-0.82, 0.15);
  for (const side of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(profile, { depth: 0.05, bevelEnabled: false, curveSegments: 10 });
    g.rotateY(Math.PI / 2);
    g.translate(side > 0 ? 0.4 : -0.45, 0, 0);
    red.push(g);
    // Gold piping along the top edge.
    const edge = new THREE.CatmullRomCurve3([v(0, 0.86, 0.82), v(0, 0.64, 0.55), v(0, 0.54, 0.1), v(0, 0.53, -0.45), v(0, 0.6, -0.85), v(0, 0.78, -1.0)]);
    const pipe = new THREE.TubeGeometry(edge, 24, 0.022, 5, false);
    pipe.translate(side * 0.448, 0, 0);
    gold.push(pipe);
  }
  red.push(box(0.84, 0.05, 1.56, 0, 0.17, -0.02)); // floor
  red.push(box(0.84, 0.72, 0.05, 0, 0.5, 0.8)); // back
  red.push(box(0.84, 0.36, 0.05, 0, 0.36, -0.76, -0.35)); // dash
  gold.push(box(0.9, 0.04, 0.06, 0, 0.87, 0.8)); // top rail of the back
  velvet.push(box(0.78, 0.12, 0.52, 0, 0.24, 0.42)); // seat, top at the sledge's cushion height
  velvet.push(box(0.78, 0.44, 0.1, 0, 0.52, 0.72, -0.12)); // backrest

  // Runners: long and low, curling up and back over the front.
  for (const side of [-1, 1]) {
    const x = side * 0.42;
    const curve = new THREE.CatmullRomCurve3([v(x, 0.05, 0.98), v(x, 0.035, 0.2), v(x, 0.04, -0.62), v(x, 0.16, -1.06), v(x, 0.44, -1.2), v(x, 0.62, -1.02), v(x, 0.55, -0.9)]);
    gold.push(new THREE.TubeGeometry(curve, 40, 0.032, 6, false));
    for (const z of [0.62, 0.05, -0.5]) dark.push(rod(v(x, 0.05, z), v(x, 0.16, z), 0.02));
  }
  body.add(merged(red, mat(RED, 0.45, 0.05)), merged(gold, mat(GOLD, 0.32, 0.75)), merged(velvet, mat(VELVET, 0.9)), merged(dark, mat(DARK, 0.7)));
  return body;
}

const tmp = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const tmpQ = new THREE.Quaternion();

/** Every strap is one stretched cylinder, all of them in one draw call. */
class Straps {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3();
  constructor(count: number, color: number) {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    geo.translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(geo, mat(color, 0.55, 0.1), count);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  begin() {
    this.n = 0;
  }
  add(a: THREE.Vector3, b: THREE.Vector3, r: number) {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    const d = tmpB.copy(b).sub(a);
    const len = d.length();
    if (len < 1e-4) return;
    tmpQ.setFromUnitVectors(UP, d.divideScalar(len));
    this.m.compose(a, tmpQ, this.s.set(r, len, r));
    this.mesh.setMatrixAt(this.n++, this.m);
  }
  /** A strap that sags in the middle by `sag`. */
  hang(a: THREE.Vector3, b: THREE.Vector3, r: number, sag: number) {
    const mid = tmp.copy(a).add(b).multiplyScalar(0.5);
    mid.y -= sag;
    const m = mid.clone();
    this.add(a, m, r);
    this.add(m, b, r);
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function makeSleigh(): Sleigh {
  const body = new THREE.Group();
  // The model faces -Z like the riders. If it fails to load, the old plain-shape sleigh stands in.
  loadModel().then(
    (model) => body.add(model.clone()),
    (err) => {
      console.warn('Sleigh model failed to load, using the plain one', err);
      const plain = buildBody();
      plain.scale.set(0.9, 1.6, 0.85);
      plain.position.z = 0.1;
      body.add(plain);
    },
  );
  const team = new THREE.Group();
  team.position.set(0, 0, SLEIGH_HITCH);
  const deer = [-1, 1].map((side, i) => {
    const d = new Reindeer(i * 1.7 + 0.4, i ? 1.03 : 0.98);
    d.root.position.set(side * TEAM_X, 0, TEAM_Z + (i ? 0.04 : -0.03));
    team.add(d.root);
    return d;
  });

  // The pole runs out between the two from the nose of the sleigh, with a yoke across their chests,
  // and a swingletree across the nose for the traces.
  const wood: THREE.BufferGeometry[] = [];
  const gold: THREE.BufferGeometry[] = [];
  wood.push(rod(v(0, BAR_Y - 0.04, 0.08), v(0, 0.8, TEAM_Z - 0.5), 0.028, 6));
  wood.push(
    rod(v(-TEAM_X + 0.16, 0.8, TEAM_Z - 0.48), v(TEAM_X - 0.16, 0.8, TEAM_Z - 0.48), 0.022, 6),
  );
  wood.push(rod(v(-TEAM_X - 0.02, BAR_Y, 0.02), v(TEAM_X + 0.02, BAR_Y, 0.02), 0.026, 6));
  for (const s of [-1, 1]) {
    gold.push(ball(0.035, s * (TEAM_X + 0.03), BAR_Y, 0.02));
    gold.push(ball(0.03, s * (TEAM_X - 0.15), 0.8, TEAM_Z - 0.48));
  }
  gold.push(ball(0.045, 0, 0.8, TEAM_Z - 0.5));
  team.add(merged(wood, mat(DARK, 0.7)), merged(gold, mat(GOLD, 0.3, 0.8)));

  const lines = new THREE.Group();
  const straps = new Straps(24, 0x4a1612);
  lines.add(straps.mesh);

  const ends: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  const steps: Footfall[] = [];
  return {
    body,
    team,
    lines,
    animate(dt, speed, air, lean = 0, dip = 0) {
      steps.length = 0;
      for (const d of deer) {
        d.animate(dt, speed, air, lean, dip);
        steps.push(...d.steps);
      }
    },
    rig(rider, hands) {
      rider.updateMatrixWorld(true);
      straps.begin();
      for (let i = 0; i < 2; i++) {
        const d = deer[i]!;
        const side = i ? 1 : -1;
        // Traces: both sides of each reindeer back to the swingletree on the nose.
        for (const s of [-1, 1]) {
          const ring = rider.worldToLocal(d.ring(s, tmp.set(0, 0, 0)).clone());
          const hook = rider.worldToLocal(
            team.localToWorld(ends[0]!.set(side * TEAM_X + s * 0.17, BAR_Y, 0.02)).clone(),
          );
          straps.hang(ring, hook, 0.011, 0.06);
        }
        // Reins: the bit on each side back to the hand on that side, slack enough to droop.
        if (hands) {
          for (const s of [-1, 1]) {
            const bit = rider.worldToLocal(d.bit(s, tmp.set(0, 0, 0)).clone());
            straps.hang(bit, hands[s < 0 ? 0 : 1], 0.007, 0.16);
          }
        }
      }
      straps.end();
    },
    steps: () => steps,
    strides: () => deer[0]!.strides,
  };
}
