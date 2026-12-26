import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Outfit, Ride } from './models';
import { makeSki } from './Ski';
import { makeSled } from './Sled';
import { makeSleigh, SLEIGH_FOOT, SLEIGH_HITCH, SLEIGH_SEAT_LIFT, type Sleigh } from './Sleigh';
import type { Footfall } from './Reindeer';
import { dropChute, HAT_ON_MODEL, HATS, makeChute, makeHat, makeWings } from './Flight';
import { SkierSkin, loadSkin } from './SkierSkin';
import { height } from './terrain';
import type { TrickPose } from './tricks';
import acts from './acts.json';
import { RiderAnim, type Moment, type RiderStyle } from './RiderAnim';
import { DiveAnimator, type DiveMoves } from './diveAnim';

export type Act = keyof typeof acts;
const ACT_RATE = 12; // frames a second in acts.json

/**
 * A jointed skier. `pose` places the joints procedurally while riding; `launch` hands the same joints
 * to a Verlet ragdoll, so a crash carries on from exactly the pose and speed it happened at.
 * Rider faces -Z, +X is their right.
 */
const JOINTS = ['hip', 'chest', 'head', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hpL', 'hpR', 'knL', 'knR', 'anL', 'anR'] as const;
type Joint = (typeof JOINTS)[number];
type V3 = [number, number, number];

// Bone lengths of the rigged model, at its in-game scale.
const UPPER_ARM = 0.255;
const FOREARM = 0.265;
const THIGH = 0.42;
const SHIN = 0.41;
const SPINE = 0.46;
const LEG_DROP = 0.1; // leg sockets sit below the hip joint
const POLE = 1.18;

/** Distances the ragdoll keeps. The last groups are braces that stop the body folding flat. */
const STICKS: [Joint, Joint, number][] = [
  ['hip', 'chest', SPINE],
  ['chest', 'head', 0.2],
  ['chest', 'shL', 0.2],
  ['chest', 'shR', 0.2],
  ['shL', 'shR', 0.4],
  ['hip', 'hpL', 0.148],
  ['hip', 'hpR', 0.148],
  ['hpL', 'hpR', 0.216],
  ['shL', 'elL', UPPER_ARM],
  ['shR', 'elR', UPPER_ARM],
  ['elL', 'haL', FOREARM],
  ['elR', 'haR', FOREARM],
  ['hpL', 'knL', THIGH],
  ['hpR', 'knR', THIGH],
  ['knL', 'anL', SHIN],
  ['knR', 'anR', SHIN],
  ['shL', 'hpL', 0.56],
  ['shR', 'hpR', 0.56],
  ['shL', 'hpR', 0.63],
  ['shR', 'hpL', 0.63],
  ['head', 'shL', 0.283],
  ['head', 'shR', 0.283],
];
const KEEP_APART: [Joint, Joint, number][] = [
  ['hpL', 'anL', 0.38],
  ['hpR', 'anR', 0.38],
  ['shL', 'haL', 0.22],
  ['shR', 'haR', 0.22],
  ['knL', 'knR', 0.16],
  ['head', 'hip', 0.56],
];

const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.15 });

class Parts {
  private list: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at));
    g.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.list.push(g);
    return this;
  }

  /** Turned shape from [radius, height] pairs. */
  lathe(profile: [number, number][], color: number, depth = 1, at: V3 = [0, 0, 0]): this {
    const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 22);
    return this.add(geo.scale(1, 1, depth), color, at);
  }

  build(mat: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(mergeGeometries(this.list)!, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}

const WHITE = 0xf4f6fa;
const DARK = 0x1c1f2a;
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();

/** Torso runs up +Y from the hips. Front is -Z. */
function torsoMesh(o: Outfit) {
  const dark = shade(o.jacket, 0.55);
  return new Parts()
    .lathe([[0, -0.14], [0.13, -0.13], [0.185, -0.05], [0.18, 0.02]], o.trousers, 0.85)
    .lathe([[0.19, -0.04], [0.197, 0.0], [0.18, 0.05], [0.175, 0.14], [0.205, 0.28], [0.225, 0.39], [0.2, 0.48], [0.12, 0.55], [0.075, 0.58], [0, 0.58]], o.jacket, 0.78)
    .lathe([[0.183, 0.11], [0.187, 0.13], [0.195, 0.19], [0.196, 0.21]], WHITE, 0.79)
    .lathe([[0.199, -0.035], [0.203, -0.01], [0.198, 0.015]], dark, 0.79)
    // Collar, zip and a race pack with a coloured flash.
    .add(new THREE.TorusGeometry(0.088, 0.034, 10, 20), o.trim, [0, 0.565, 0], [Math.PI / 2, 0, 0])
    .add(new THREE.BoxGeometry(0.014, 0.46, 0.012), dark, [0, 0.27, -0.168], [-0.05, 0, 0])
    .add(new THREE.CapsuleGeometry(0.105, 0.17, 6, 14).scale(1.1, 1, 0.62), DARK, [0, 0.32, 0.185])
    .add(new THREE.BoxGeometry(0.15, 0.035, 0.02), o.trim, [0, 0.36, 0.25])
    .add(new THREE.BoxGeometry(0.15, 0.035, 0.02), o.trim, [0, 0.27, 0.25])
    .add(new THREE.BoxGeometry(0.035, 0.36, 0.02), DARK, [-0.1, 0.36, -0.155], [0.16, 0, 0])
    .add(new THREE.BoxGeometry(0.035, 0.36, 0.02), DARK, [0.1, 0.36, -0.155], [0.16, 0, 0])
    .build(cloth);
}

/** Origin at the head joint. */
function headMesh(o: Outfit) {
  const shell = new THREE.SphereGeometry(0.152, 26, 18, 0, Math.PI * 2, 0, 1.95).scale(1, 1.02, 1.14);
  return new Parts()
    .add(new THREE.SphereGeometry(0.118, 18, 14).scale(1, 1.15, 1), 0xe9b48c, [0, -0.02, -0.018])
    .add(new THREE.SphereGeometry(0.022, 8, 8), 0xdfa27a, [0, -0.03, -0.14])
    .add(shell, o.trim, [0, 0.025, 0.012], [-0.1, 0, 0])
    .add(new THREE.TorusGeometry(0.148, 0.013, 8, 28, Math.PI).rotateY(Math.PI / 2).scale(1, 1.06, 1.14), WHITE, [0, 0.03, 0.01])
    .add(new THREE.TorusGeometry(0.15, 0.014, 8, 28).scale(1, 1.14, 1), DARK, [0, 0.0, 0.012], [Math.PI / 2 - 0.1, 0, 0])
    // Goggles: frame, then a tinted lens sitting proud of it.
    .add(new THREE.CapsuleGeometry(0.05, 0.1, 6, 14).rotateZ(Math.PI / 2).scale(1.05, 1, 0.75), DARK, [0, 0.012, -0.115])
    .add(new THREE.CapsuleGeometry(0.04, 0.1, 6, 14).rotateZ(Math.PI / 2).scale(1.02, 1, 0.75), 0xff9a2e, [0, 0.013, -0.128])
    .add(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, 1.5, 1.2), shade(o.trim, 0.6), [0, -0.02, -0.02])
    .build(gloss);
}

/** Limbs run along +Y from their first joint. */
function limbMesh(len: number, r0: number, r1: number, color: number, extra?: (p: Parts) => void) {
  const mid = (r0 + r1) / 2 + 0.008;
  const p = new Parts().lathe(
    [[0, -r0 * 0.8], [r0 * 0.75, -r0 * 0.5], [r0, 0], [mid, len * 0.45], [r1, len], [r1 * 0.7, len + r1 * 0.55], [0, len + r1 * 0.75]],
    color,
  );
  extra?.(p);
  return p.build(cloth);
}

/** `bare` leaves the hand off, for when a proper glove goes on the end. */
const forearm = (o: Outfit, bare = false) =>
  limbMesh(FOREARM, 0.062, 0.05, o.jacket, (p) => {
    if (bare) return;
    p.add(new THREE.CylinderGeometry(0.062, 0.058, 0.06, 14), WHITE, [0, FOREARM - 0.06, 0]);
    p.add(new THREE.SphereGeometry(0.066, 14, 12).scale(1, 1.2, 1), DARK, [0, FOREARM + 0.03, 0]);
    p.add(new THREE.SphereGeometry(0.03, 8, 8), DARK, [0.045, FOREARM + 0.03, 0.03]);
  });

/** Knee to ankle. The bone points down, so local +Z is the toe. */
const shin = (o: Outfit) =>
  limbMesh(SHIN, 0.088, 0.068, o.trousers, (p) => {
    p.add(new THREE.CylinderGeometry(0.082, 0.094, 0.2, 14), WHITE, [0, SHIN - 0.1, 0]);
    p.add(new THREE.BoxGeometry(0.03, 0.16, 0.02), o.trim, [0, SHIN - 0.1, 0.085]);
    p.add(new THREE.CapsuleGeometry(0.062, 0.16, 6, 12).rotateX(Math.PI / 2).scale(0.95, 1, 1), WHITE, [0, SHIN + 0.06, 0.05]);
    p.add(new THREE.BoxGeometry(0.11, 0.03, 0.31), DARK, [0, SHIN + 0.115, 0.04]);
    for (const y of [0.0, 0.05]) p.add(new THREE.BoxGeometry(0.135, 0.018, 0.05), o.trim, [0, SHIN + y - 0.01, 0.075]);
  });

/** Just the boot and a hand's width of trouser: all you see of your legs when you look down. */
function bootMesh(o: Outfit) {
  const p = new Parts();
  p.lathe([[0, SHIN - 0.27], [0.06, SHIN - 0.265], [0.078, SHIN - 0.24], [0.082, SHIN - 0.12], [0.07, SHIN]], o.trousers);
  p.add(new THREE.CylinderGeometry(0.07, 0.084, 0.16, 16), 0xe8ecf4, [0, SHIN - 0.05, 0]);
  p.add(new THREE.CapsuleGeometry(0.06, 0.17, 6, 12).rotateX(Math.PI / 2).scale(0.95, 1, 1), 0xe8ecf4, [0, SHIN + 0.06, 0.05]);
  p.add(new THREE.BoxGeometry(0.11, 0.03, 0.31), DARK, [0, SHIN + 0.115, 0.04]);
  for (const y of [-0.05, 0.0, 0.05]) p.add(new THREE.BoxGeometry(0.13, 0.016, 0.05), o.trim, [0, SHIN + y, 0.07]);
  return p.build(gloss);
}

function skiMesh(o: Outfit) {
  const p = new Parts();
  // Shaped ski: wide tip, narrow waist, flared tail, with the tip curling up.
  const shape = new THREE.Shape();
  const half: [number, number][] = [[0.0, -0.92], [0.035, -0.9], [0.058, -0.78], [0.044, -0.1], [0.052, 0.72], [0.03, 0.78], [0, 0.785]];
  half.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  [...half].reverse().forEach(([x, y]) => shape.lineTo(-x, y));
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: false, curveSegments: 4 });
  body.rotateX(Math.PI / 2).translate(0, 0.03, 0);
  const curl = (g: THREE.BufferGeometry) => {
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const d = Math.max(0, -pos.getZ(i) - 0.72);
      pos.setY(i, pos.getY(i) + d * d * 3.2);
    }
    g.computeVertexNormals();
    return g;
  };
  p.add(curl(body), o.trim);
  p.add(new THREE.BoxGeometry(0.03, 0.006, 1.3), WHITE, [0, 0.033, 0.02]);
  p.add(new THREE.BoxGeometry(0.075, 0.035, 0.1), DARK, [0, 0.045, -0.17]);
  p.add(new THREE.BoxGeometry(0.075, 0.05, 0.1), DARK, [0, 0.05, 0.17]);
  return p.build(gloss);
}

/** Origin at the grip, running along +Y to the tip. */
function poleMesh(o: Outfit) {
  return new Parts()
    .add(new THREE.CylinderGeometry(0.006, 0.0095, POLE, 8), 0xc9ced8, [0, POLE / 2, 0])
    .add(new THREE.CylinderGeometry(0.017, 0.015, 0.13, 10), DARK, [0, 0.025, 0])
    .add(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), o.trim, [0, 0.3, 0])
    .add(new THREE.CylinderGeometry(0.045, 0.02, 0.018, 14), o.trim, [0, POLE - 0.08, 0])
    .build(gloss);
}

/** A thick race glove closed round the pole. The pole runs along Y, the wrist comes in from +X and +Z is the back of a right hand. */
function fistMesh(o: Outfit) {
  const glove = 0x23262f;
  const p = new Parts();
  // Palm, then four fat fingers stacked down the handle, each curling right round it.
  p.add(new THREE.CapsuleGeometry(0.046, 0.045, 8, 14).scale(1.1, 1, 0.92), glove, [0.04, 0, 0.004]);
  for (let i = 0; i < 4; i++) {
    const y = 0.046 - i * 0.03;
    p.add(new THREE.TorusGeometry(0.033, 0.0185, 10, 16, 4.6).rotateX(Math.PI / 2).rotateY(0.7), glove, [0, y, 0]);
  }
  // The thumb lies flat across the top of the fingers.
  p.add(new THREE.CapsuleGeometry(0.0175, 0.05, 6, 10).rotateZ(Math.PI / 2), glove, [0.004, -0.044, -0.04], [0, 0.35, 0]);
  p.add(new THREE.SphereGeometry(0.03, 12, 10).scale(1.2, 0.55, 1.1), glove, [0.006, -0.056, 0]);
  // Hard guards over the knuckles and a padded back.
  for (let i = 0; i < 4; i++) p.add(new THREE.CapsuleGeometry(0.0105, 0.022, 4, 8).rotateZ(Math.PI / 2), o.trim, [0.006, 0.046 - i * 0.03, 0.05]);
  p.add(new THREE.CapsuleGeometry(0.026, 0.028, 6, 12).scale(1, 1, 0.4), o.jacket, [0.056, 0, 0.044]);
  return p.build(cloth);
}

/** Glove cuff along the forearm, from inside the sleeve (origin) up to the fist. */
function cuffMesh(o: Outfit) {
  return new Parts()
    .lathe([[0.03, -0.03], [0.062, -0.025], [0.066, 0.02], [0.052, 0.065], [0.043, 0.1], [0.04, 0.15], [0, 0.17]], 0x23262f)
    .add(new THREE.TorusGeometry(0.064, 0.009, 8, 20), o.trim, [0, 0.004, 0], [Math.PI / 2, 0, 0])
    .add(new THREE.TorusGeometry(0.045, 0.009, 8, 18), 0x10121a, [0, 0.095, 0], [Math.PI / 2, 0, 0])
    .build(cloth);
}

export interface SkierPose {
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number; // -1..1
  brake: number; // 0..1
  air: number; // 0..1
  /** Flying on the wings, or hanging from the parachute. */
  wings?: boolean;
  chute?: boolean;
  /** Hanging from the eagle's talons: arms up like under the canopy, but no canopy and the skis stay on. */
  hang?: boolean;
  tuck: number; // 0..1
  pushPhase: number; // 0..1, or below 0 when not poling
  trick?: { pose: TrickPose | null; spin: number; flip: number; roll: number; board: number };
  speed: number;
  kick: number; // -1..1: a boot going out to the left or right
  reach?: number; // -1..1: an arm going out to grab someone
  tug?: number; // -1..1: being hauled over to that side
  dip: number; // knee compression, 0 or below
  /** Sideways g of the turn: the legs fold under it at the apex. */
  load?: number;
  /** 0..1 just after an edge change, when the body rises and the skis go light. */
  unweight?: number;
  /** -1..1: one ski held up off the snow, same sign as steer (positive lifts the right one). */
  lift?: number;
  /** 0..1: balance going, so the body and the lifted ski tremble. */
  shaky?: number;
  /** On a sledge, -1..1: a heel dug into the snow on that side to haul it round. */
  heel?: number;
  /** On a sledge, 0..1: just slammed over a roller. */
  jolt?: number;
  /** Over the finish line: the medal won (0 none .. 4 Hex). Leave out while still racing. */
  cheer?: number;
  /** 0..1: ski low and hard, hips inside the turn and both skis well up on edge. */
  deep?: number;
  /** 0..1: riding stance. Knees well bent, chest over them, arms out wide and the poles trailing. */
  low?: number;
  /** 0..1: standing easy on both skis, poles planted, looking at the view. */
  stand?: number;
  /** The head-first and ice-dive moves, keyed in diveAnim.ts. */
  dive?: DiveMoves;
  time: number;
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpD = new THREE.Vector3();
const feet = new THREE.Euler(0, 0, 0, 'YXZ');
const SEAT = 0.3; // height of the sledge's cushion
const turnQ = new THREE.Quaternion();
const turnE = new THREE.Euler(0, 0, 0, 'YXZ');
const basis = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const mix = THREE.MathUtils.lerp;

export class Skier {
  readonly group = new THREE.Group();
  ragdoll = false;
  /** What a tumbling rider lands on. The open mountain has ground of its own. */
  ground: (x: number, z: number) => number = height;
  /** Settles once the real model is on, or has failed and the built-in body stays. */
  readonly dressed: Promise<void>;
  /** The body and skis are on, which is all the menu shows. */
  readonly seen: Promise<void>;

  private j = Object.fromEntries(JOINTS.map((n) => [n, new THREE.Vector3()])) as Record<Joint, THREE.Vector3>;
  private prev = Object.fromEntries(JOINTS.map((n) => [n, new THREE.Vector3()])) as Record<Joint, THREE.Vector3>;
  private bones: { mesh: THREE.Mesh; a: Joint; b: Joint; left?: Joint; right?: Joint }[];
  private head: THREE.Mesh;
  private torso: THREE.Mesh;
  private skis: THREE.Mesh[];
  private poles: THREE.Mesh[];
  private fists: THREE.Mesh[];
  private cuffs: THREE.Mesh[];
  private fp = false;
  private air = { wings: 0, chute: 0 };
  private hangOnly = false;
  private wingSet: THREE.Group | null = null;
  private canopy: THREE.Group | null = null;
  private hat: THREE.Group | null = null;
  private hatOn = 0;
  private upL = new THREE.Vector3();
  private upR = new THREE.Vector3();
  private stroke = { reach: 0, drive: 0, dip: 0, time: 0 };
  private sled: THREE.Group | null = null;
  /** Only built the first time somebody climbs into one. */
  private sleigh: Sleigh | null = null;
  private ride: Ride = 'skis';
  private realSkis = false;
  private tips = [new THREE.Vector3(), new THREE.Vector3()];
  private loose = [0, 1].map(() => ({ vel: new THREE.Vector3(), spin: new THREE.Vector3() }));
  private w = { low: 0, deep: 0, stand: 0, lean: 0, brake: 0, air: 0, tuck: 0, push: 0, grab: 0, load: 0, float: 0, lift: 0 };
  private skin_: SkierSkin | null = null;
  private look = new THREE.Vector3(0, 1, 0);
  private stride = 1; // which leg skates next
  private lastPhase = -1;
  private grab: TrickPose | '' = '';
  private board = 0;
  /** The last way they turned, and 1..0 of the pole plant that starts each new turn. */
  private edge = 0;
  private plant = 0;
  /** Something has this rider by the shoulders: where it is holding them, in world space. */
  hold: THREE.Vector3 | null = null;
  private pin = new THREE.Vector3();
  /** Metres the snow lets the body in: someone going under. The gear stays on top. */
  sink = 0;
  /** A ski left standing in the snow, and how it stands. */
  private stuck: { at: THREE.Vector3; turn: THREE.Quaternion } | null = null;

  /** The gear slides on by itself instead of tumbling. */
  private glide = false;
  /** The acting on top of the procedural pose: landings, get-ups, celebrations, personality. */
  private anim = new RiderAnim();
  private nudge = this.anim.nudge;
  private diver = new DiveAnimator();

  /** `recolour` dresses the shared model in this outfit. The player keeps the original colours. */
  constructor(private outfit: Outfit, recolour = true) {
    const o = outfit;
    const arm = () => limbMesh(UPPER_ARM, 0.074, 0.062, o.jacket);
    const thigh = () => limbMesh(THIGH, 0.115, 0.09, o.trousers);
    this.torso = torsoMesh(o);
    this.head = headMesh(o);
    this.bones = [
      { mesh: this.torso, a: 'hip', b: 'chest', left: 'shL', right: 'shR' },
      { mesh: arm(), a: 'shL', b: 'elL' },
      { mesh: arm(), a: 'shR', b: 'elR' },
      { mesh: forearm(o), a: 'elL', b: 'haL' },
      { mesh: forearm(o), a: 'elR', b: 'haR' },
      { mesh: thigh(), a: 'hpL', b: 'knL' },
      { mesh: thigh(), a: 'hpR', b: 'knR' },
      { mesh: shin(o), a: 'knL', b: 'anL', left: 'hpL', right: 'hpR' },
      { mesh: shin(o), a: 'knR', b: 'anR', left: 'hpL', right: 'hpR' },
    ];
    this.skis = [skiMesh(o), skiMesh(o)];
    this.poles = [poleMesh(o), poleMesh(o)];
    this.fists = [fistMesh(o), fistMesh(o)];
    this.cuffs = [cuffMesh(o), cuffMesh(o)];
    this.fists[0]!.scale.z = -1; // a left hand is a right hand in the mirror
    this.group.rotation.order = 'YXZ';
    this.group.add(...this.bones.map((b) => b.mesh), this.head, ...this.skis, ...this.poles);
    // Ride the simple built-in body until the real model has been decoded.
    const sledge = makeSled(recolour ? { ...o } : null)
      .then((sled) => {
        this.sled = sled;
        this.group.add(sled);
        this.setRide(this.ride);
      })
      .catch((err: unknown) => console.warn('Sledge model unavailable, staying on skis', err));
    const body = loadSkin()
      .then((source) => {
        this.skin_ = new SkierSkin(source, recolour ? o : null);
        this.group.add(this.skin_.root);
        this.group.add(...this.fists, ...this.cuffs);
        for (const b of this.bones) b.mesh.visible = false;
        this.head.visible = false;
      })
      .catch((err: unknown) => console.warn('Skier model unavailable, using the built-in one', err));
    const boards = Promise.all([0, 1].map(() => makeSki(recolour ? { ...o } : null)))
      .then((made) => {
        made.forEach((m, i) => {
          this.skis[i]!.geometry = new THREE.BufferGeometry();
          this.skis[i]!.add(m);
        });
        this.realSkis = true;
      })
      .catch((err: unknown) => console.warn('Ski model unavailable, using the built-in one', err));
    const wings = makeWings(o)
      .then((g) => {
        g.visible = false;
        this.wingSet = g;
        this.group.add(g);
      })
      .catch((err: unknown) => console.warn('Wings unavailable', err));
    this.seen = Promise.all([body, boards]).then(() => this.wear(this.outfit));
    this.dressed = Promise.all([body, sledge, boards, wings]).then(() => this.wear(this.outfit));
  }

  /** The plain arms, used on their own in first person. */
  private get sleeves() {
    return this.bones.slice(1, 5);
  }

  /** And the plain legs and boots. */
  private get legs() {
    return this.bones.slice(5, 9);
  }

  private foldCanopy() {
    if (!this.canopy) return;
    this.group.remove(this.canopy);
    dropChute(this.canopy);
    this.canopy = null;
  }

  private putOn(index: number) {
    this.hatOn = index;
    if (this.hat) this.group.remove(this.hat);
    this.hat = null;
    void makeHat(index)
      ?.then((hat) => {
        // Changed their mind while it was being made.
        if (this.hatOn !== index) return;
        this.hat = hat;
        this.group.add(hat);
      })
      .catch((err: unknown) => console.warn('Hat unavailable', err));
  }

  /**
   * Off the edge: face down under the wings, or hanging below the canopy with the skis strapped to your back.
   * Everything the ground pose worked out is eased over to this.
   */
  private fly(p: SkierPose) {
    const { j } = this;
    const wings = this.air.wings;
    const chute = this.air.chute;
    const on = Math.max(wings, chute);
    if (this.wingSet) {
      this.wingSet.visible = wings > 0.02;
      // Snaps open a little past flat and settles.
      const k = 1 + 2.7 * Math.pow(wings - 1, 3) + 1.7 * Math.pow(wings - 1, 2);
      this.wingSet.scale.set(Math.max(0.02, k), Math.max(0.02, Math.min(1, wings * 1.5)), Math.max(0.02, Math.min(1, wings * 1.5)));
    }
    if (chute > 0.02 && !this.canopy && !this.hangOnly) {
      this.canopy = makeChute(this.outfit);
      this.group.add(this.canopy);
    }
    if (this.canopy) this.canopy.visible = chute > 0.02 && !this.hangOnly;
    for (const pole of this.poles) pole.visible = on < 0.3 && !this.sledding && !this.onFoot;
    if (this.fp && this.wingSet) this.wingSet.visible = false;
    if (on < 0.01) return;
    const sway = Math.sin(p.time * 2.1) * 0.05 + p.steer * 0.16;
    const flutter = Math.sin(p.time * 31) * 0.006;
    const to = (n: Joint, prone: V3, hang: V3) => {
      const [a, b] = [prone, hang];
      const u = chute / Math.max(1e-4, wings + chute);
      j[n].lerp(tmpA.set(mix(a[0], b[0] + sway * (1.6 - b[1]) * 0.5, u), mix(a[1], b[1], u), mix(a[2], b[2], u)), on);
    };
    const bank = p.steer * 0.12;
    to('hip', [0, 1.0, 0.2], [0, 0.95, 0.05]);
    to('chest', [0, 1.08 + flutter, -0.25], [0, 1.41, 0]);
    to('head', [0, 1.2, -0.43], [0, 1.6, -0.06]);
    for (const [s, sh, el, ha, hp, kn, an] of [[-1, 'shL', 'elL', 'haL', 'hpL', 'knL', 'anL'], [1, 'shR', 'elR', 'haR', 'hpR', 'knR', 'anR']] as const) {
      to(sh, [s * 0.2, 1.08 - s * bank, -0.22], [s * 0.2, 1.41, 0]);
      to(el, [s * 0.38, 0.98 - s * bank, -0.1], [s * 0.36, 1.58, -0.08]);
      to(ha, [s * 0.44, 0.93 - s * bank, 0.14], [s * 0.24, 1.8 - Math.max(0, p.steer * s) * 0.3, -0.12]);
      to(hp, [s * 0.11, 0.97, 0.26], [s * 0.11, 0.85, 0.05]);
      to(kn, [s * 0.14, 0.98 + flutter * s, 0.67], [s * 0.13, 0.47, -0.1 + sway * s]);
      to(an, [s * 0.15, 1.05 - flutter * s, 1.06], [s * 0.12, 0.08, 0.06 + sway * s]);
      this.tips[s < 0 ? 0 : 1]!.set(j[ha].x + s * 0.1, j[ha].y - 0.2, j[ha].z + 1.1);
    }
    this.look.lerp(tmpA.set(p.steer * 0.2, 0.7, -0.62 + chute * 0.5).normalize(), on).normalize();
    // Spine, and which way is out of the back.
    const up = tmpA.copy(j.chest).sub(j.hip).normalize();
    const back = tmpB.set(0, 0, 1).addScaledVector(up, -up.z).normalize();
    if (back.y < 0 && wings > chute) back.negate();
    if (wings > chute) back.set(0, 1, 0).addScaledVector(up, -up.y).normalize();
    const right = tmpD.crossVectors(up, back).normalize();
    basis.makeBasis(right, back, tmpC.copy(up).negate());
    const along = turnQ.setFromRotationMatrix(basis);
    const mid = tmpC.copy(j.hip).lerp(j.chest, 0.62);
    if (this.wingSet && wings > 0.02) {
      this.wingSet.position.copy(mid).addScaledVector(back, 0.1);
      this.wingSet.quaternion.copy(along);
    }
    if (this.canopy && chute > 0.02) {
      const open = Math.min(1, chute * 1.15);
      this.canopy.scale.set(open, 0.4 + 0.6 * open, open);
      this.canopy.position.set(j.chest.x, j.chest.y + 0.05, j.chest.z);
      this.canopy.rotation.set(0.06 + Math.sin(p.time * 1.3) * 0.02, 0, -sway * 0.7 - p.steer * 0.16);
    }
    if (!this.sledding) for (const ski of this.skis) ski.visible = !this.onFoot;
    if (on > 0.35 && !this.sledding && !this.hangOnly && !(this.fp && chute >= wings)) {
      this.skis.forEach((ski, i) => {
        ski.position.copy(mid).addScaledVector(back, wings > chute ? 0.02 : 0.24).addScaledVector(right, (i ? 1 : -1) * 0.1);
        ski.quaternion.copy(along);
        // On the wings they are strapped flat behind you, where you cannot see them yourself.
        ski.visible = !this.onFoot && !(this.fp && wings > chute);
      });
    }
  }

  /** Change into another outfit. */
  private shaded = true;
  /** Far off, nobody can see a shadow this small. Drawing it costs as much as drawing the skier again. */
  castShadows(on: boolean) {
    if (on === this.shaded) return;
    this.shaded = on;
    this.group.traverse((x) => {
      if (!on && x.castShadow) x.userData['casts'] = true;
      if (x.userData['casts']) x.castShadow = on;
    });
  }

  wear(o: Outfit) {
    if (this.canopy && (o.jacket !== this.outfit.jacket || o.trim !== this.outfit.trim)) this.foldCanopy();
    this.outfit = o;
    if ((o.hat ?? 0) !== this.hatOn) this.putOn(o.hat ?? 0);
    this.group.traverse((x) => {
      const mat = (x as THREE.Mesh).material as THREE.Material | undefined;
      const worn = mat?.userData?.['wear'] as { jacket: THREE.Color; trim: THREE.Color; trousers?: THREE.Color; pattern: { value: number } } | undefined;
      worn?.jacket.set(o.jacket);
      worn?.trim.set(o.trim);
      worn?.trousers?.set(o.trousers);
      if (worn) worn.pattern.value = o.pattern ?? 0;
    });
    this.sleeves.forEach((b, i) => (b.mesh.geometry = (i < 2 ? limbMesh(UPPER_ARM, 0.074, 0.062, o.jacket) : forearm(o, !!this.skin_)).geometry));
    for (const f of this.fists) f.geometry = fistMesh(o).geometry;
    for (const c of this.cuffs) c.geometry = cuffMesh(o).geometry;
    if (this.skin_) {
      const dark = { ...o, trousers: 0x1b1d26 };
      this.legs.forEach((b, i) => (b.mesh.geometry = (i < 2 ? limbMesh(THIGH, 0.115, 0.09, dark.trousers) : bootMesh(dark)).geometry));
    }
    if (!this.realSkis) for (const s of this.skis) s.geometry = skiMesh(o).geometry;
    for (const p of this.poles) p.geometry = poleMesh(o).geometry;
  }

  /** Play a recorded performance (Mixamo, see scripts/bake-acts.mjs) standing at `at`, with the gear put away. */
  act(name: Act, time: number, at: THREE.Vector3, yaw: number) {
    const frames = acts[name] as number[][];
    const last = frames.length - 1;
    // There and back again, so a clip that was never a loop does not jump.
    const t = (time * ACT_RATE) % (last * 2);
    const f = t > last ? last * 2 - t : t;
    const i = Math.min(last - 1, Math.floor(f));
    const u = f - i;
    const a = frames[i]!;
    const b = frames[i + 1]!;
    this.ragdoll = false;
    this.group.position.copy(at);
    this.group.rotation.set(0, yaw, 0);
    JOINTS.forEach((n, k) => {
      const v = (o: number) => mix(a[k * 3 + o]!, b[k * 3 + o]!, u) / 1000;
      this.j[n].set(v(0), v(1), v(2));
    });
    this.look.copy(this.j.head).sub(this.j.chest).normalize();
    for (const m of [...this.skis, ...this.poles]) m.visible = false;
    if (this.sled) this.sled.visible = false;
    if (this.sleigh)
      this.sleigh.body.visible = this.sleigh.team.visible = this.sleigh.lines.visible = false;
    for (const s of this.skis) s.quaternion.identity();
    this.tips.forEach((tip, side) => tip.copy(side ? this.j.haR : this.j.haL).add(tmpA.set(0, -1, -0.2)));
    this.skin();
  }

  /** Turn this rider into a pale, see-through echo. */
  async haunt(): Promise<THREE.MeshBasicMaterial> {
    await this.dressed;
    const pale = new THREE.MeshBasicMaterial({ color: 0x8fe9ff, transparent: true, opacity: 0.36, depthWrite: false });
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = pale;
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.renderOrder = 3;
    });
    return pale;
  }

  /** On your own two feet: nothing under you, nothing in your hands. */
  onFoot = false;

  setRide(ride: Ride) {
    this.ride = ride;
    if (ride === 'sleigh' && !this.sleigh) {
      this.sleigh = makeSleigh();
      this.group.add(this.sleigh.body, this.sleigh.team, this.sleigh.lines);
    }
    const on = this.sledding;
    if (this.sled) this.sled.visible = on && ride === 'sledge';
    if (this.sleigh)
      this.sleigh.body.visible =
        this.sleigh.team.visible =
        this.sleigh.lines.visible =
          on && ride === 'sleigh';
    for (const m of [...this.skis, ...this.poles]) m.visible = !on && !this.onFoot;
  }

  /** Sat down in something: the sledge, or the sleigh. Both use the same pose. */
  private get sledding(): boolean {
    return ((this.ride === 'sledge' && this.sled !== null) || (this.ride === 'sleigh' && this.sleigh !== null)) && !this.onFoot;
  }

  /** Whatever the rider is sat in. */
  private get hull(): THREE.Group {
    return this.ride === 'sleigh' ? this.sleigh!.body : this.sled!;
  }

  /** What flies off in a crash. The reindeer run on without you. */
  private get gear(): THREE.Object3D[] {
    if (!this.sledding) return this.skis;
    return this.ride === 'sleigh' ? [this.sleigh!.body, this.sleigh!.team] : [this.sled!];
  }

  private sole = new THREE.Vector3();

  /** How far the skis would have to come up to clear `top`, measured on the skis themselves, wherever the pose has put them. */
  under(top: (x: number, z: number) => number): number {
    this.group.updateMatrixWorld();
    let most = 0;
    for (const ski of this.gear)
      for (const along of [-0.8, 0, 0.8]) {
        const p = ski.localToWorld(this.sole.set(0, 0, along));
        most = Math.max(most, top(p.x, p.z) + 0.012 - p.y);
      }
    return most;
  }

  /** Where the camera should look: the hips, in world space. */
  get centre(): THREE.Vector3 {
    return this.group.localToWorld(tmpC.copy(this.j.hip));
  }

  eye(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld();
    return this.group.localToWorld(out.copy(this.j.head));
  }

  /** In first person you see your arms, poles and skis, but not the inside of your own head. */
  setFirstPerson(on: boolean) {
    this.fp = on;
    if (this.skin_) {
      this.skin_.hideHead(on);
      for (const b of [...this.sleeves, ...this.legs.slice(2)]) b.mesh.visible = on;
    }
    else this.head.visible = this.torso.visible = !on;
  }

  /** Play a one-off moment on top of whatever the rider is doing. */
  play(name: Moment, power = 1) {
    this.anim.play(name, power);
  }

  /** How this rider moves: a rival's personality, or null for the player. */
  set style(s: RiderStyle) {
    this.anim.style = s;
  }

  reset() {
    this.anim.reset();
    this.ragdoll = this.glide = false;
    this.air.wings = this.air.chute = 0;
    if (this.wingSet) this.wingSet.visible = false;
    if (this.canopy) this.canopy.visible = false;
    this.hold = this.stuck = null;
    this.sink = 0;
    this.sled?.scale.setScalar(1);
    if (this.sleigh) {
      for (const o of [this.sleigh.body, this.sleigh.team]) o.scale.setScalar(1);
      this.sleigh.team.position.set(0, 0, SLEIGH_HITCH);
    }
    this.setRide(this.ride);
    Object.assign(this.w, { lean: 0, brake: 0, air: 0, tuck: 0, push: 0, grab: 0, load: 0, float: 0, lift: 0 });
  }

  pose(p: SkierPose, dt: number) {
    const { j, w } = this;
    this.ragdoll = false;
    this.group.position.copy(p.position);
    this.group.rotation.set(p.pitch, p.yaw, p.roll);
    const trick = p.trick;
    this.board = trick?.board ?? 0;
    if (trick && (trick.spin || trick.flip || trick.roll)) {
      // Turn about the body's own middle. About the feet it looks like a plank on a hinge.
      const middle = this.sledding ? 0.55 : 0.85;
      const lift = tmpA.set(0, middle, 0);
      const turned = tmpB.copy(lift).applyQuaternion(turnQ.setFromEuler(turnE.set(trick.flip, trick.spin, trick.roll)));
      this.group.position.add(lift.sub(turned).applyQuaternion(this.group.quaternion));
      this.group.quaternion.multiply(turnQ);
    }

    const n = this.anim.update(dt, {
      time: p.time,
      speed: p.speed,
      airborne: p.air > 0.5,
      air: w.air,
      sled: this.sledding,
      lean: w.lean,
      spin: trick?.spin ?? 0,
      flip: trick?.flip ?? 0,
      roll: trick?.roll ?? 0,
      idle: p.speed < 0.8 && p.air < 0.5 && p.pushPhase < 0 && !this.onFoot && !p.wings && !p.chute,
      cheer: p.cheer ?? -1,
      fp: this.fp,
    });
    this.nudge = n;
    const k = 1 - Math.exp(-11 * dt);
    const pushing = p.pushPhase >= 0 ? 1 : 0;
    w.brake += (p.brake * n.brake - w.brake) * k;
    w.air += (p.air - w.air) * k;
    w.tuck += (p.tuck - w.tuck) * k;
    w.lean += (p.steer - w.lean) * k;
    w.push += (pushing - w.push) * (1 - Math.exp(-16 * dt));
    w.deep += ((p.deep ?? 0) * (1 - w.air) - w.deep) * k;
    w.low += ((p.low ?? 0) * (1 - w.air * 0.5) - w.low) * k;
    w.stand = p.stand ?? 0;
    const phase = Math.max(0, p.pushPhase);
    // One stroke: reach forward, crunch down on the poles, follow through, recover.
    const reach = pushing * Math.max(0, Math.sin(Math.min(1, phase / 0.3) * Math.PI * 0.5) * (phase < 0.3 ? 1 : Math.max(0, 1 - (phase - 0.3) / 0.15)));
    const drive = pushing * THREE.MathUtils.smoothstep(phase, 0.3, 0.6) * (1 - THREE.MathUtils.smoothstep(phase, 0.72, 1));
    this.stroke = { reach, drive, dip: p.dip, time: p.time };
    if (p.pushPhase >= 0 && p.pushPhase < this.lastPhase) this.stride *= -1;
    this.lastPhase = p.pushPhase;
    this.air.wings += ((p.wings ? 1 : 0) - this.air.wings) * (1 - Math.exp(-(p.wings ? 9 : 12) * dt));
    const hanging = !!p.chute || !!p.hang;
    // Up under the talons fast; the hands open faster still.
    this.air.chute += ((hanging ? 1 : 0) - this.air.chute) * (1 - Math.exp(-(p.hang ? 9 : hanging ? 5 : 14) * dt));
    if (hanging) this.hangOnly = !p.chute;
    else if (this.air.chute < 0.02) this.hangOnly = false;
    const pose = trick?.pose ?? null;
    if (pose) this.grab = pose;
    w.grab += ((pose ? 1 : 0) - w.grab) * (1 - Math.exp(-13 * dt));

    if (this.sledding) {
      this.sit(p, dt);
      this.dive(p, dt);
      this.fly(p);
      this.skin();
      return;
    }

    const ground = 1 - w.air;
    // Every new turn starts with a pole in the snow and the weight coming up off the skis.
    const way = Math.abs(p.steer) > 0.3 ? Math.sign(p.steer) : 0;
    if (way && way !== this.edge) {
      if (this.edge && p.speed > 10) this.plant = 1;
      this.edge = way;
    }
    this.plant = Math.max(0, this.plant - dt * 2.9);
    const pop = Math.sin(this.plant * Math.PI) * ground;
    const carve = Math.abs(w.lean) * ground;
    // Chatter from the snow travels up through the knees and fades out before the head.
    const chatter = Math.sin(p.time * 23) * 0.008 * Math.min(1, p.speed / 40) * ground + Math.sin(p.time * 2.2) * 0.006;

    // Tall, forward and over the boots. Only a full tuck or a hard landing gets low.
    // Some tricks fold you up. The open ones are all about length.
    const open = this.grab === 'spread' || this.grab === 'daffy' ? w.grab : 0;
    const shut = w.grab - open;
    // Pressure: through the apex of a hard turn the legs fold under the load, then extend as the edges change.
    w.load += (Math.min(1.6, p.load ?? 0) * ground - w.load) * (1 - Math.exp(-8 * dt));
    w.float += ((p.unweight ?? 0) * ground - w.float) * (1 - Math.exp(-16 * dt));
    w.lift += ((p.lift ?? 0) - w.lift) * (1 - Math.exp(-14 * dt));
    const shake = (p.shaky ?? 0) * Math.sin(p.time * 31) * 0.025;
    let crouch = n.crouch + 0.09 + w.tuck * 0.62 + carve * 0.05 + w.load * 0.09 - w.float * 0.1 + w.brake * 0.2 + w.air * 0.16 + w.deep * (0.24 + carve * 0.16) + w.low * 0.4 * (1 - w.tuck) - w.stand * 0.06 + drive * 0.3 - reach * 0.2 + shut * 0.62 - open * 0.3 - p.dip * 1.1 - pop * 0.34;
    // Through your own eyes you stand taller, so your chest and arms stay out of the view.
    crouch = THREE.MathUtils.clamp(this.fp ? crouch * 0.6 : crouch, 0, 1);
    const bend = THREE.MathUtils.clamp(
      n.bend + 0.5 + w.deep * 0.2 + w.low * 0.3 * (1 - w.tuck) - w.stand * 0.36 + w.tuck * 0.72 - w.brake * 0.28 + carve * 0.12 + drive * 0.65 - reach * 0.25 - w.air * 0.1 + shut * 0.35 - open * 0.4 - p.dip * 0.5,
      0.08,
      this.fp ? 0.16 : 1.35,
    );

    // Skating: drive off one angled ski and glide over the other.
    const skate = w.push * Math.sin(Math.min(1, phase / 0.75) * Math.PI) * this.stride;
    // Skis pulled up for a grab still need room for the shins between them and the hips.
    const hipY = Math.max(mix(1.07, 0.6, crouch), 0.6 + shut * 0.42 * w.air) + chatter;
    // Standing on one leg the hips move right over the ski that is still down.
    j.hip.set(w.lean * (0.13 + w.deep * 0.2) * ground - skate * 0.12 - w.lift * 0.07 + shake, hipY, 0.02 + crouch * 0.2).add(n.hip);
    // Angulation: hips drop into the turn while the shoulders stay stacked over the skis.
    const tilt = -w.lean * (0.3 + w.deep * 0.16) * ground + skate * 0.1 + n.tilt;
    j.chest.set(j.hip.x + Math.sin(tilt) * SPINE, j.hip.y + Math.cos(bend) * SPINE, j.hip.z - Math.sin(bend) * SPINE);
    this.look.set(Math.sin(tilt) * 0.4 + w.lean * 0.1, 1, -0.1 - bend * 0.12).add(n.look).normalize();
    j.head.copy(j.chest).addScaledVector(this.look, 0.2);
    // Shoulders counter the hips and square up to the fall line.
    const twist = -w.lean * 0.07 + skate * 0.05 + n.twist;
    const drop = Math.sin(tilt) * 0.2;
    j.shL.set(j.chest.x - 0.2, j.chest.y + drop, j.chest.z + twist);
    j.shR.set(j.chest.x + 0.2, j.chest.y - drop, j.chest.z - twist);
    j.hpL.set(j.hip.x - 0.108, j.hip.y - LEG_DROP, j.hip.z);
    j.hpR.set(j.hip.x + 0.108, j.hip.y - LEG_DROP, j.hip.z);

    this.lunge(-p.kick, 0.15);
    this.lunge(p.reach ?? 0, 0.3);
    this.lunge(p.tug ?? 0, 0.36);
    const held = (name: TrickPose) => (this.grab === name ? w.grab : 0);
    const daffy = held('daffy');
    const spread = held('spread');
    const tail = held('tail');
    const mute = held('mute');
    const tuck = held('tuck');

    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const inside = Math.max(0, w.lean * s) * ground;
      const outside = Math.max(0, -w.lean * s) * ground;
      const kick = Math.max(0, skate * s); // this leg is the one driving
      const boot = Math.max(0, p.kick * s); // and this one is going into somebody
      // The free foot on one-ski skiing: lifted clear, tip up, tucked in beside the boot that carries you.
      const up = Math.max(0, w.lift * s);

      // Feet stay hip-width. The inside ski leads a turn; a skate angles out and trails behind.
      const ski = this.skis[i]!;
      const wobble = Math.sin(p.time * 5 + i * 2) * 0.03 * w.air;
      ski.position.set(
        s * (0.115 + w.low * 0.045 + w.brake * 0.29 + inside * 0.03 + w.air * 0.02 + kick * 0.2 + spread * 0.56 + boot * 0.64),
        w.air * 0.05 + (tail + mute) * 0.4 + tuck * 0.46 + spread * 0.3 + daffy * 0.12 + inside * 0.03 + boot * 0.58 + up * (0.3 + shake * 2),
        inside * -0.07 + outside * 0.02 + wobble + kick * 0.22 - daffy * s * 0.46 - boot * 0.12 + up * 0.06,
      );
      ski.rotation.set(
        wobble + daffy * s * 0.95 + tail * 0.5 + mute * 0.15 + up * 0.3,
        s * (w.brake * 0.44 - w.air * 0.03) - kick * s * 0.42 - spread * s * 0.12,
        -w.lean * (0.34 + w.deep * 0.3) * ground + kick * s * 0.18 + spread * s * 0.34 + boot * s * 0.95 + w.brake * s * 0.2,
        'YXZ',
      );
      ski.position.add(n.ski[i]!);
      ski.rotation.x += n.skiRot[i]!.x;
      ski.rotation.y += n.skiRot[i]!.y;
      ski.rotation.z += n.skiRot[i]!.z;
      // Out in front, where you see them run ahead of you down the hill.
      if (this.fp) ski.position.z -= 0.46;
      ski.scale.set(this.fp ? 1.15 : 1, 1, this.fp ? 1.2 : 1);
      if (this.onFoot) {
        // A flat-out run: one leg driving through while the other swings back.
        const pace = Math.min(1, p.speed / 8) * ground;
        const t = p.time * 17 + i * Math.PI;
        ski.position.set(s * 0.1, Math.max(0, Math.cos(t)) * 0.34 * pace, Math.sin(t) * 0.46 * pace);
        ski.rotation.set(Math.max(0, Math.sin(t)) * 0.9 * pace, 0, 0, 'YXZ');
      }
      const ankle = i ? j.anR : j.anL;
      const foot = tmpA.set(0, 0.15, 0.03).applyQuaternion(ski.quaternion).add(ski.position);
      // A knee bends the way its own ski points. Anything else looks broken.
      const toe = tmpB.set(0, 0, -1).applyQuaternion(ski.quaternion);
      toe.set(toe.x * 0.7 + s * 0.06, 0.15, Math.min(toe.z, -0.45));
      solve(i ? j.hpR : j.hpL, foot, THIGH, SHIN, toe, i ? j.knR : j.knL, ankle);

      // Hands ride forward and wide at waist height, then tuck, fly out, or work the poles.
      const sh = i ? j.shR : j.shL;
      const hand = tmpA.set(s * 0.37, j.chest.y - 0.3, j.chest.z - 0.26);
      hand.lerp(tmpB.set(s * 0.09, j.chest.y - 0.1, j.chest.z - 0.38), w.tuck * ground);
      // In a carve the inside hand drags low while the outside one reaches down the hill.
      hand.lerp(tmpB.set(s * 0.4 + w.lean * 0.1, j.chest.y - 0.32 - inside * 0.2 + outside * 0.1, j.chest.z - 0.2 - outside * 0.1), carve * 0.85);
      // Riding: elbows out, hands wide and low beside the knees, uneven with every turn.
      hand.lerp(tmpB.set(s * 0.53 + w.lean * 0.08, j.chest.y - 0.34 - inside * 0.16 + outside * 0.14, j.chest.z - 0.1 - outside * 0.08), w.low * 0.85 * (1 - w.tuck) * ground);
      hand.lerp(tmpB.set(s * 0.52, j.chest.y - 0.2, j.chest.z - 0.3), w.brake);
      hand.lerp(tmpB.set(s * (0.5 + wobble), j.chest.y + 0.05 + wobble * 4 * s, j.chest.z - 0.12), w.air * 0.85);
      // Standing about: arms hang easy, a little forward, each hand resting on its pole.
      hand.lerp(tmpB.set(s * 0.34, j.chest.y - 0.36, j.chest.z - 0.2 - (i ? 0.05 : 0)), w.stand);
      // Through your own eyes the hands ride higher, where you can see them work.
      if (this.fp) {
        const sway = Math.sin(p.time * 9 + i * 1.7) * 0.006 * Math.min(1, p.speed / 30);
        hand.lerp(
          tmpB.set(s * (0.68 - w.tuck * 0.32 + w.air * 0.08) + w.lean * 0.09, j.chest.y - 0.33 - inside * 0.12 + outside * 0.05 + w.air * 0.13 + chatter * 2 + sway + p.dip * 0.2, j.chest.z - 0.56 - w.tuck * 0.04),
          0.94,
        );
      }
      if (w.push > 0.01) {
        const z = mix(j.chest.z - 0.42, j.hip.z + 0.36, Math.max(drive, phase > 0.6 ? 1 - (phase - 0.6) / 0.4 : 0));
        const y = reach > 0 ? j.chest.y + 0.02 : mix(j.chest.y - 0.08, j.hip.y - 0.02, drive);
        hand.lerp(tmpB.set(s * mix(0.22, 0.3, drive), y, z), w.push);
      }
      if (w.grab > 0.01) {
        const to = tmpB.copy(ski.position);
        // A hand right on the ski, gripping its edge.
        if (this.grab === 'tail' && i === 1) to.add(tmpD.set(0.07, 0.05, 0.42));
        else if (this.grab === 'mute' && i === 0) to.copy(this.skis[1]!.position).add(tmpD.set(-0.07, 0.05, -0.3));
        else if (this.grab === 'tuck') to.add(tmpD.set(s * 0.08, 0.05, -0.22));
        // Safety: reach straight down to the outside edge of your own ski, under the boot.
        else if (this.grab === 'safety' && i === 1) to.add(tmpD.set(0.08, 0.05, -0.02));
        else to.set(s * 0.72, j.chest.y + 0.2, j.chest.z - 0.02);
        hand.lerp(to, w.grab);
      }
      n.blendHand(i, j.chest, hand, 1 - w.grab * 0.85);
      if (this.onFoot) {
        const t = p.time * 17 + i * Math.PI;
        hand.set(s * 0.3, j.chest.y - 0.24 - Math.sin(t) * 0.1, j.chest.z - 0.12 + Math.sin(t) * 0.34 * Math.min(1, p.speed / 8));
      }
      // The inside pole reaches forward for the next turn.
      const tap = this.edge === s ? pop : 0;
      hand.lerp(tmpB.set(s * 0.36, j.chest.y - 0.08, j.chest.z - 0.46), tap);
      this.grasp(hand, s, p);
      solve(sh, hand, UPPER_ARM, FOREARM, tmpB.set(s * 0.8, -0.6, 0.6), i ? j.elR : j.elL, i ? j.haR : j.haL);

      // Poles trail behind, or bite the snow during a push, a brake or a hard carve.
      const ha = i ? j.haR : j.haL;
      const reachDown = Math.min(POLE * 0.97, Math.max(0.05, ha.y));
      const planted = Math.sqrt(POLE * POLE - reachDown * reachDown);
      const tip = this.tips[i]!;
      tip.set(ha.x + s * (0.14 + w.low * 0.3 * (1 - w.tuck)), ha.y - mix(0.42, 0.12, w.tuck) + w.air * 0.14, ha.z + 1.0);
      // Seen from above, poles hang down and out instead of running back along the arms.
      if (this.fp) tip.set(ha.x - s * 0.08, ha.y - 1.05, ha.z + 0.12 + w.tuck * 0.9 + Math.min(0.3, p.speed * 0.006));
      const plant = Math.min(1, Math.max(w.push * (phase > 0.22 && phase < 0.78 ? 1 : 0.3), w.brake, inside * 0.8, w.stand));
      tip.lerp(tmpB.set(ha.x + s * 0.06, 0, ha.z + planted), plant);
      tip.lerp(tmpB.set(ha.x + s * 0.1, 0.02, ha.z - 0.12), Math.min(1, tap * 1.4));
      n.raisePole(i, ha, tip, p.time);
    }
    this.dive(p, dt);
    this.fly(p);
    this.skin();
  }

  /** The head-first and ice-dive animations, laid over the pose. */
  private dive(p: SkierPose, dt: number) {
    if (!p.dive || this.onFoot) return;
    this.diver.apply(
      {
        j: this.j,
        skis: this.skis,
        tips: this.tips,
        look: this.look,
        hull: this.sledding ? this.hull : null,
        sledding: this.sledding,
        bones: { upper: UPPER_ARM, fore: FOREARM, thigh: THIGH, shin: SHIN, spine: SPINE, legDrop: LEG_DROP },
        time: p.time,
      },
      p.dive,
      dt,
    );
  }

  /** Throw the whole upper body sideways behind the arm. */
  private lunge(shove: number, far: number) {
    if (!shove) return;
    const { j } = this;
    const x = shove * far;
    const dip = Math.abs(shove) * 0.07;
    for (const n of ['chest', 'head', 'shL', 'shR'] as const) j[n].x += x;
    j.hip.x += x * 0.45;
    (shove > 0 ? j.shR : j.shL).y -= dip;
    (shove > 0 ? j.shL : j.shR).y += dip;
    this.look.x += shove * 0.35;
    this.look.normalize();
  }

  /** Arms: one out to grab somebody, both out for balance in a kick, or windmilling when grabbed. */
  private grasp(hand: THREE.Vector3, side: number, p: SkierPose) {
    const { j } = this;
    const reach = p.reach ?? 0;
    if (p.kick) hand.lerp(tmpD.set(j.chest.x + side * 0.46, j.chest.y + 0.06, j.chest.z - 0.16), Math.abs(p.kick) * 0.8);
    if (reach * side > 0) hand.lerp(tmpD.set((side > 0 ? j.shR.x : j.shL.x) + side * 0.5, j.chest.y + 0.02, j.chest.z - 0.1), Math.abs(reach));
    if (p.tug) hand.lerp(tmpD.set(j.chest.x + side * 0.4, j.chest.y + 0.28 + Math.sin(p.time * 22 + side * 1.6) * 0.2, j.chest.z - 0.1 + Math.cos(p.time * 22 + side) * 0.2), Math.abs(p.tug));
  }

  /** On the sledge: sat low, legs out front, hands on the rails, weight thrown into the turns. */
  private sit(p: SkierPose, dt: number) {
    // The sleigh's seat is higher than the sledge's cushion.
    const SEAT_AT = SEAT + (this.ride === 'sleigh' ? SLEIGH_SEAT_LIFT : 0);
    const { j, w } = this;
    const ground = 1 - w.air;
    const sledge = this.ride === 'sledge';
    const heel = sledge ? (p.heel ?? 0) * ground : 0;
    // No suspension: rollers come up through the runners as a hard rattle, and the rider rides it out on the seat.
    const jolt = sledge ? (p.jolt ?? 0) * ground : 0;
    const thump = jolt * Math.sin(p.time * 31) * 0.045;
    const chatter = Math.sin(p.time * 27) * 0.01 * Math.min(1, p.speed / 40) * ground + thump;
    const lean = w.lean;
    // Lie back for speed, curl forward to brake or take a landing.
    const n = this.nudge;
    const back = THREE.MathUtils.clamp(0.16 + w.tuck * 0.5 - w.brake * 0.35 + w.air * 0.12 + p.dip * 0.9 - n.bend, -0.3, 1.1) - (this.grab === 'tuck' || this.grab === 'kickflip' ? w.grab * 0.5 : 0);
    const sled = this.hull;
    const sleigh = this.ride === 'sleigh';
    if (sleigh) {
      // The team runs on ahead, hitched to the nose of the sleigh.
      const team = this.sleigh!.team;
      team.position.set(0, w.air * 0.03, SLEIGH_HITCH);
      // Out in front, they swing into a turn before the sleigh does.
      team.rotation.set(-w.air * 0.04, -lean * ground * 0.32, -lean * ground * 0.06);
      this.group.updateMatrixWorld(true);
      this.sleigh!.animate(dt, p.speed, p.air, lean * ground, p.dip);
    }
    sled.position.set(0, w.air * 0.03 + Math.max(0, thump) * 0.6, 0);
    // A sledge banks onto its inside runner, and the dug-in heel kicks its tail out.
    sled.rotation.set(w.air * 0.05 + thump * 0.5, (-lean * 0.12 - heel * 0.12) * ground, -lean * (sledge ? 0.2 : 0.14) * ground);
    if (this.ride === 'sleigh') {
      // A sleigh is heavy and sits high: it rolls out over the runners in a turn, rocks on the bumps, and the
      // nose lifts a little in the air as the team pulls it up.
      const rock = Math.sin(p.time * 7.3) * 0.012 * Math.min(1, p.speed / 25) * ground;
      sled.rotation.set(-w.air * 0.06 + rock - p.dip * 0.15, -lean * 0.08 * ground, -lean * 0.2 * ground + rock * 0.5);
    }
    const held = (name: TrickPose) => (this.grab === name ? w.grab : 0);
    const fly = held('superman');
    const free = held('kickflip');
    const tuck = held('tuck');
    const loose = held('nohands');
    // The sledge drops away and rolls about its own middle while the rider hangs above it.
    sled.position.set(Math.sin(this.board) * 0.2, sled.position.y - free * 0.3 + 0.2 * (1 - Math.cos(this.board)), 0);
    sled.rotation.z += this.board;

    // Down in the cockpit, back against the seat.
    // On a sledge the weight is the steering: hips slide across the seat and the shoulders throw into the turn.
    j.hip.set(lean * (sledge ? 0.1 : 0.06) + n.hip.x, SEAT_AT + 0.08 + chatter + p.dip * 0.1 + n.hip.y, 0.3);
    const tilt = (lean * (sledge ? 0.55 : 0.42) + heel * 0.12) * ground + n.tilt;
    j.chest.set(j.hip.x + Math.sin(tilt) * SPINE, j.hip.y + Math.cos(back) * Math.cos(tilt) * SPINE, j.hip.z + Math.sin(back) * SPINE);
    this.look.set(Math.sin(tilt) * 0.4, 1, -0.12 - back * 0.25).add(n.look);
    if (free) {
      j.hip.y += free * 0.42;
      j.chest.y += free * 0.42;
    }
    if (fly) {
      // Stretched out flat behind, holding on by the hands.
      j.hip.lerp(tmpA.set(0, SEAT_AT + 0.44, 0.66), fly);
      j.chest.lerp(tmpA.set(0, SEAT_AT + 0.5, 0.2), fly);
      this.look.lerp(tmpA.set(0, 0.6, -0.8), fly);
    }
    this.look.normalize();
    j.head.copy(j.chest).addScaledVector(this.look, 0.2);
    const drop = Math.sin(tilt) * 0.2;
    j.shL.set(j.chest.x - 0.2, j.chest.y + drop, j.chest.z);
    j.shR.set(j.chest.x + 0.2, j.chest.y - drop, j.chest.z);
    j.hpL.set(j.hip.x - 0.108, j.hip.y - LEG_DROP * 0.4, j.hip.z - 0.06);
    j.hpR.set(j.hip.x + 0.108, j.hip.y - LEG_DROP * 0.4, j.hip.z - 0.06);

    this.lunge(-p.kick, 0.14);
    this.lunge(p.reach ?? 0, 0.26);
    this.lunge(p.tug ?? 0, 0.32);
    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const inside = Math.max(0, lean * s) * ground;
      const outside = Math.max(0, -lean * s) * ground;
      const flail = w.air * Math.sin(p.time * 6 + i * 2.4) * 0.05;
      // Heels on the front bar. Braking digs them into the snow either side.
      const foot = tmpA.set(
        s * (0.15 + w.brake * 0.22 + loose * 0.18),
        SEAT_AT + 0.07 - w.brake * 0.2 + w.air * 0.06 + flail,
        -0.46 - w.brake * 0.02,
      );
      if (sleigh) {
        // Boots on the floor of the footwell, braced against the dash. Too high up to dig a heel into the snow.
        foot.set(
          s * (0.13 + loose * 0.12),
          SLEIGH_FOOT.y + w.air * 0.05 + flail + w.brake * 0.04,
          SLEIGH_FOOT.z - w.brake * 0.05,
        );
      }
      // Legs run out under the nose, where the hull hides them.
      else
        foot.lerp(
          tmpB.set(s * 0.1, 0.2, -0.52),
          1 - Math.max(w.air * 0.25, free, fly, w.brake * 0.9),
        );
      foot.lerp(tmpB.set(s * 0.17, SEAT_AT + 0.62, -0.22), free);
      foot.lerp(tmpB.set(s * 0.16, SEAT_AT + 0.5 + flail, 1.5), fly);
      foot.lerp(tmpB.set(s * 0.82, SEAT_AT + 0.24, -0.2), Math.max(0, p.kick * s));
      // The inside heel goes over the side and into the snow.
      foot.lerp(tmpB.set(s * 0.44, 0.04, -0.28), Math.max(0, heel * s));
      solve(i ? j.hpR : j.hpL, foot, THIGH, SHIN, tmpB.set(s * 0.18, fly > 0.5 ? -1 : 1, 0), i ? j.knR : j.knL, i ? j.anR : j.anL);
      this.skis[i]!.quaternion.setFromEuler(feet.set(0.95 - w.brake * 0.4, -s * 0.14, 0));

      const hand = tmpA.set(s * 0.17, SEAT_AT + 0.3, -0.1);
      if (sleigh) {
        // Reins in both fists out over the knees. Into a turn the inside hand draws back; to slow, both haul in.
        hand.set(s * 0.15, SEAT_AT + 0.3 + inside * 0.05, -0.2 + inside * 0.16 - outside * 0.05);
        hand.lerp(tmpB.set(s * 0.17, SEAT_AT + 0.4, 0.06), w.brake * 0.85);
      } else {
        // The inside hand trails in the snow through a turn while the outside one hauls on the rail.
        hand.lerp(tmpB.set(s * 0.56, 0.13, 0.16), inside * 0.9);
        hand.lerp(tmpB.set(s * 0.27, SEAT_AT + 0.16, -0.16), outside * 0.7);
      }
      // In the air one arm goes up; a trick throws both.
      hand.lerp(tmpB.set(s * 0.5, j.chest.y + 0.36 + flail, j.chest.z - 0.1), Math.max(loose, free, i ? w.air * 0.6 * (1 - Math.max(tuck, fly)) : 0));
      hand.lerp(tmpB.set(s * 0.27, SEAT_AT + 0.16, -0.16), Math.max(fly, tuck));
      // Paddling off: both mitts reach forward into the snow beside the runners and shove back.
      if (sledge && (this.stroke.reach || this.stroke.drive)) {
        hand.lerp(tmpB.set(s * 0.44, 0.07, -0.3), this.stroke.reach * ground);
        hand.lerp(tmpB.set(s * 0.44, 0.05, 0.45), this.stroke.drive * ground);
      }
      n.blendHand(i, j.chest, hand, 1 - w.grab * 0.85);
      if (this.fp) hand.lerp(tmpB.set(s * 0.26, SEAT_AT + 0.3, -0.34), 0.7 * ground);
      this.grasp(hand, s, p);
      solve(i ? j.shR : j.shL, hand, UPPER_ARM, FOREARM, tmpB.set(s * 0.9, 0.1, 0.5), i ? j.elR : j.elL, i ? j.haR : j.haL);
      const ha = i ? j.haR : j.haL;
      if (sledge) this.tips[i]!.copy(ha);
      else this.tips[i]!.set(ha.x, ha.y - 0.3, ha.z - 0.9);
    }
    if (sleigh) this.sleigh!.rig(this.group, [j.haL, j.haR]);
  }

  /** Hooves of the sleigh team that came down this frame, in world space. Empty off the sleigh. */
  hoofSteps(): Footfall[] {
    return this.ride === 'sleigh' && this.sleigh && this.sleigh.team.visible
      ? this.sleigh.steps()
      : [];
  }

  /** Strides of the sleigh team, for the bells. */
  get gallops(): number {
    return this.sleigh?.strides() ?? 0;
  }

  /** World position of a pole tip, for snow puffs. */
  poleTip(i: 0 | 1, out: THREE.Vector3): THREE.Vector3 {
    return this.group.localToWorld(out.copy(this.tips[i]!));
  }

  // --- Ragdoll ---------------------------------------------------------------

  /** Let go of the body. `vel` is the launch velocity, `spin` the tumble, both in world space. `rollOn` sends the gear on alone. */
  launch(vel: THREE.Vector3, spin: THREE.Vector3, dt = 1 / 120, rollOn?: THREE.Vector3) {
    this.glide = !!rollOn;
    this.group.updateMatrixWorld();
    const m = this.group.matrixWorld.clone();
    for (const n of JOINTS) this.j[n].applyMatrix4(m);
    for (const t of this.tips) t.applyMatrix4(m);
    if (this.sleigh) this.sleigh.lines.visible = false;
    this.gear.forEach((ski, i) => {
      ski.updateMatrix();
      ski.matrix.premultiply(m).decompose(ski.position, ski.quaternion, ski.scale);
      const l = this.loose[i]!;
      const s = i ? 1 : -1;
      l.vel.copy(vel).multiplyScalar(0.75 + Math.random() * 0.3);
      l.vel.x += s * (3 + Math.random() * 5);
      l.vel.y += 4 + Math.random() * 6;
      l.spin.set(Math.random() * 14 - 7, Math.random() * 18 - 9, Math.random() * 14 - 7);
      if (rollOn) {
        // Pulled clean out of it: the gear carries on down the hill without them.
        l.vel.copy(rollOn);
        l.spin.set(0, 0, 0);
      }
      if (this.sleigh && ski === this.sleigh.team) {
        // Reindeer keep their feet. They bolt on down the hill, upright.
        l.vel.set(vel.x, 0, vel.z).multiplyScalar(0.9);
        l.spin.set(0, 0, 0);
      }
    });
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    const centre = this.j.hip.clone();
    for (const n of JOINTS) {
      const v = tmpA.copy(this.j[n]).sub(centre).cross(spin).negate().add(vel);
      this.prev[n].copy(this.j[n]).addScaledVector(v, -dt);
    }
    this.ragdoll = true;
    this.setFirstPerson(false);
  }

  /** Leave one ski standing at `at`, the way they always end up. */
  leaveSki(at: THREE.Vector3, yaw: number) {
    if (this.sledding || !this.gear.length) return;
    this.stuck = { at: at.clone(), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(1.32, yaw, 0.16, 'YXZ')) };
  }

  stepRagdoll(dt: number) {
    const { j, prev, hold, ground: height } = this;
    const keep = hold ? 0.985 : 0.9992;
    if (hold) this.pin.copy(j.chest).lerp(hold, 0.25);
    for (const n of JOINTS) {
      const p = j[n];
      const vx = (p.x - prev[n].x) * keep;
      const vy = (p.y - prev[n].y) * keep;
      const vz = (p.z - prev[n].z) * keep;
      prev[n].copy(p);
      p.set(p.x + vx, p.y + vy - 20 * dt * dt, p.z + vz);
    }
    for (let pass = 0; pass < 6; pass++) {
      for (const [a, b, len] of STICKS) relax(j[a], j[b], len, false);
      for (const [a, b, len] of KEEP_APART) relax(j[a], j[b], len, true);
      if (hold) {
        // Hung up by the shoulders. Everything below swings.
        j.chest.copy(this.pin);
        j.shL.set(this.pin.x - 0.2, this.pin.y, this.pin.z);
        j.shR.set(this.pin.x + 0.2, this.pin.y, this.pin.z);
      }
    }
    for (const n of JOINTS) {
      const p = j[n];
      const top = height(p.x, p.z) + (n === 'head' ? 0.15 : n === 'chest' || n === 'hip' ? 0.17 : 0.08);
      if (this.sink > 0 && p.y < top) {
        // Under the surface: snow packs round everything and stops it.
        prev[n].x += (p.x - prev[n].x) * 0.14;
        prev[n].y += (p.y - prev[n].y) * 0.05;
        prev[n].z += (p.z - prev[n].z) * 0.14;
      }
      const floor = top - this.sink;
      if (p.y >= floor) continue;
      // Bounce a little, and let the snow drag on whatever is touching it.
      const vy = p.y - prev[n].y;
      p.y = floor;
      prev[n].y = floor + vy * 0.32;
      prev[n].x += (p.x - prev[n].x) * 0.035;
      prev[n].z += (p.z - prev[n].z) * 0.035;
    }
    this.gear.forEach((ski, i) => {
      const l = this.loose[i]!;
      if (i === 0 && this.stuck) {
        const k = 1 - Math.exp(-16 * dt);
        ski.position.lerp(this.stuck.at, k);
        ski.quaternion.slerp(this.stuck.turn, k);
        return;
      }
      if (this.sleigh && ski === this.sleigh.team) {
        ski.position.addScaledVector(l.vel, dt);
        ski.position.y = height(ski.position.x, ski.position.z);
        l.vel.multiplyScalar(1 - 0.35 * dt);
        this.sleigh.animate(dt, Math.hypot(l.vel.x, l.vel.z), 0, 0, 0);
        return;
      }
      l.vel.y -= 20 * dt;
      ski.position.addScaledVector(l.vel, dt);
      ski.rotation.x += l.spin.x * dt;
      ski.rotation.y += l.spin.y * dt;
      ski.rotation.z += l.spin.z * dt;
      const floor = height(ski.position.x, ski.position.z) + 0.04;
      if (ski.position.y < floor || this.glide) {
        ski.position.y = floor;
        if (this.glide) l.vel.set(l.vel.x * 0.999, 0, l.vel.z * 0.999);
        else l.vel.set(l.vel.x * 0.7, Math.abs(l.vel.y) * 0.4, l.vel.z * 0.8);
        l.spin.multiplyScalar(0.6);
      }
    });
    // Poles hang from the wrist straps.
    for (const i of [0, 1] as const) {
      const ha = i ? j.haR : j.haL;
      const el = i ? j.elR : j.elL;
      const t = this.tips[i]!;
      t.y -= 6 * dt;
      t.lerp(tmpA.copy(ha).sub(el).multiplyScalar(3).add(ha), 0.04);
      t.sub(ha).setLength(POLE).add(ha);
      t.y = Math.max(t.y, height(t.x, t.z) + 0.02);
    }
    this.skin();
  }

  /**
   * Hang the arms on the view itself, once the camera is in place, so no slope, jump or glance can ever leave them
   * floating somewhere odd. The poles still hang straight down, whichever way you look.
   */
  holdUp(cam: THREE.Camera) {
    if (!this.fp || !this.skin_ || this.sledding || this.ragdoll || this.w.grab > 0.25) return;
    const aloft = Math.max(this.air.wings, this.air.chute);
    const { j, w, stroke } = this;
    this.group.updateMatrixWorld();
    const local = (v: THREE.Vector3) => this.group.worldToLocal(v.applyMatrix4(cam.matrixWorld));
    const down = tmpD.set(0, -1, 0).applyQuaternion(turnQ.copy(this.group.quaternion).invert()).clone();
    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const inside = Math.max(0, w.lean * s) * (1 - w.air);
      const beat = Math.sin(stroke.time * 9 + i * 1.7) * 0.006;
      const ha = i ? j.haR : j.haL;
      const el = i ? j.elR : j.elL;
      // Wide and low. They come together in a tuck, reach and slam in a push, and float up in the air.
      const x = s * (0.6 + this.air.wings * 0.12 - this.air.chute * 0.14 - w.tuck * 0.33 + w.air * 0.05 + w.brake * 0.06 - stroke.reach * 0.16) + w.lean * 0.05;
      const y = -0.36 + this.air.wings * 0.06 + this.air.chute * 0.66 + aloft * 0.04 + w.tuck * 0.03 + w.air * 0.1 - inside * 0.1 + stroke.reach * 0.24 - stroke.drive * 0.1 + stroke.dip * 0.14 + beat;
      const z = -0.66 - stroke.reach * 0.1 + stroke.drive * 0.1;
      local(ha.set(x, y, z));
      const out = tmpB.set(s * 0.8, -0.5, 0.34).normalize();
      local(el.set(x + out.x * FOREARM, y + out.y * FOREARM, z + out.z * FOREARM));
      local((i ? this.upR : this.upL).set(x + out.x * FOREARM + s * 0.6, y + out.y * FOREARM - 0.4, z + out.z * FOREARM + 0.25));
      // Hang, trailing a little with speed and a lot in a tuck.
      const tip = this.tips[i]!;
      tip.copy(ha).addScaledVector(down, 1);
      tip.x -= s * 0.06;
      tip.z += 0.15 + w.tuck * 0.9 - stroke.reach * 0.35 + stroke.drive * 0.5;
    }
    this.skin();
  }

  /** In first person the arms come in low from the sides of the view, bent at the elbow. */
  private sleeve() {
    const { j } = this;
    const [upL, upR, foreL, foreR] = this.sleeves;
    for (const b of this.sleeves) b.mesh.scale.x = b.mesh.scale.z = 1.22; // a padded jacket
    for (const c of this.cuffs) c.scale.set(1.2, 1, 1.2);
    for (const [side, up, fore, el, ha] of [[-1, upL!, foreL!, j.elL, j.haL], [1, upR!, foreR!, j.elR, j.haR]] as const) {
      // Elbow out and down, so the forearm comes in from the side of the view.
      // The rest of the arm runs on out past the edge of the view.
      const from = tmpB.copy(side < 0 ? this.upL : this.upR);
      fore.mesh.position.copy(el);
      fore.mesh.quaternion.setFromUnitVectors(UP, tmpA.copy(ha).sub(el).normalize());
      up.mesh.position.copy(from);
      up.mesh.quaternion.setFromUnitVectors(UP, tmpA.copy(el).sub(from).normalize());
      up.mesh.scale.y = Math.max(0.1, el.distanceTo(from) / UPPER_ARM);
    }
  }

  /** Stretch the meshes over the joints. */
  private skin() {
    const { j } = this;
    if (this.hat) {
      const up = tmpA.copy(this.ragdoll ? tmpB.copy(j.head).sub(j.chest) : this.look).normalize();
      const fit = HATS[this.hatOn]!;
      this.hat.visible = !this.fp;
      const right = tmpB.copy(j.shR).sub(j.shL);
      right.addScaledVector(up, -right.dot(up)).normalize();
      basis.makeBasis(right, up, tmpC.crossVectors(right, up));
      this.hat.quaternion.setFromRotationMatrix(basis);
      this.hat.position.copy(j.head).addScaledVector(up, fit.lift).addScaledVector(tmpC, fit.back);
      this.hat.scale.setScalar(1);
    }
    if (this.skin_ && this.fp) {
      this.sleeve();
      this.legs.forEach((b, i) => (b.mesh.visible = i > 1 && this.air.wings < 0.3));
      for (const b of this.legs) {
        b.mesh.position.copy(j[b.a]);
        const y = tmpA.copy(j[b.b]).sub(j[b.a]).normalize();
        if (b.left && b.right) orient(b.mesh, y, tmpB.copy(j[b.right]).sub(j[b.left]));
        else b.mesh.quaternion.setFromUnitVectors(UP, y);
      }
    }
    if (this.skin_) {
      const look = this.ragdoll ? this.look.copy(j.head).sub(j.chest).normalize() : this.look;
      this.skin_.update(j, look, this.ragdoll ? null : [this.skis[0]!.quaternion, this.skis[1]!.quaternion]);
      // The real model's head sits well above the stick body's head joint, so a hat placed on that joint ends up
      // buried in the jacket. Put it on the top of the model's own head instead.
      if (this.hat && this.skin_.crown(tmpA, tmpB)) {
        const fit = HATS[this.hatOn]!;
        this.group.updateMatrixWorld();
        const aboveWorld = tmpB.multiplyScalar(0.1).add(tmpA);
        const top = this.group.worldToLocal(tmpA.clone());
        const up = this.group.worldToLocal(aboveWorld.clone()).sub(top).normalize();
        const right = tmpB.copy(j.shR).sub(j.shL);
        right.addScaledVector(up, -right.dot(up)).normalize();
        basis.makeBasis(right, up, tmpC.crossVectors(right, up));
        this.hat.quaternion.setFromRotationMatrix(basis);
        // Sized for the bigger stick helmet, the hat would float round this head as a loose ring.
        this.hat.scale.setScalar(HAT_ON_MODEL);
        this.hat.position.copy(top).addScaledVector(up, -fit.crown).addScaledVector(tmpC, fit.back * HAT_ON_MODEL);
      }
      this.placePoles();
      return;
    }
    for (const b of this.bones) {
      b.mesh.position.copy(j[b.a]);
      const y = tmpA.copy(j[b.b]).sub(j[b.a]).normalize();
      if (b.left && b.right) orient(b.mesh, y, tmpB.copy(j[b.right]).sub(j[b.left]));
      else b.mesh.quaternion.setFromUnitVectors(UP, y);
    }
    this.head.position.copy(j.head);
    const neck = tmpA.copy(j.head).sub(j.chest).normalize();
    // Keep the eyes on the slope: only follow part of the neck's lean while riding.
    if (!this.ragdoll) neck.lerp(UP, 0.75).normalize();
    orient(this.head, neck, tmpB.copy(j.shR).sub(j.shL));
    this.placePoles();
  }

  private placePoles() {
    const { j } = this;
    this.poles.forEach((pole, i) => {
      const ha = i ? j.haR : j.haL;
      // Grip sits in the palm, a little past the wrist.
      pole.position.copy(ha).addScaledVector(tmpB.copy(ha).sub(i ? j.elR : j.elL).normalize(), 0.085);
      pole.quaternion.setFromUnitVectors(UP, tmpA.copy(this.tips[i]!).sub(pole.position).normalize());
      // Wrist faces back along the forearm, pole straight through the fingers.
      orient(this.fists[i]!, tmpA, tmpB.negate());
      this.fists[i]!.position.copy(pole.position);
      const along = tmpB.copy(ha).sub(i ? j.elR : j.elL).normalize();
      this.cuffs[i]!.position.copy(ha).addScaledVector(along, -0.07);
      this.cuffs[i]!.quaternion.setFromUnitVectors(UP, along);
    });
  }
}

function orient(mesh: THREE.Mesh, y: THREE.Vector3, right: THREE.Vector3) {
  const x = right.addScaledVector(y, -right.dot(y)).normalize();
  basis.makeBasis(x, y, tmpC.crossVectors(x, y));
  mesh.quaternion.setFromRotationMatrix(basis);
}

function relax(a: THREE.Vector3, b: THREE.Vector3, len: number, onlyPush: boolean) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dy, dz) || 1e-5;
  if (onlyPush && d > len) return;
  const k = ((d - len) / d) * 0.5;
  a.set(a.x + dx * k, a.y + dy * k, a.z + dz * k);
  b.set(b.x - dx * k, b.y - dy * k, b.z - dz * k);
}

/** Two-bone IK. `bend` is the direction the middle joint should point. */
function solve(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, bend: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3) {
  const dir = tmpC.copy(target).sub(root);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.004);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  bend.addScaledVector(dir, -bend.dot(dir)).normalize();
  mid.copy(root).addScaledVector(dir, along).addScaledVector(bend, out);
  end.copy(root).addScaledVector(dir, d);
}
