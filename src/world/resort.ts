import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  CHUNK_LEN,
  canyonAt,
  cliffAt,
  course,
  crevasseNear,
  halfAt,
  isRace,
  inLane,
  lakeAt,
  laneHole,
  lineX,
  peakNear,
  rimHeight,
  sectionAt,
  trackCenter,
  tunnelAt,
  type Obstacle,
} from '../terrain';
import { LANE, laneX, routeAt } from '../shortcuts';
import { Build, at, rnd } from './build';
import { raceArt } from './alpine';
import { assemble, layers, stand, type Layers, type Materials } from './features';
import { crowdGeometry } from './kit';

/**
 * Ski-resort dressing: chalets, snowcats, ski racks, snowmen, piste signs, flags, race fencing, banners and slalom
 * gates. Every kind is one instanced mesh, placed off the run so nothing ever stands on the racing line.
 */

const lin = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const SNOW = 0xf7fbff;

/** Alpine chalet: stone base dug into the bank, timber storey, balcony and a deep roof of snow. Faces +Z. */
export function chaletGeometry(): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const b = new Build();
  const glow = new Build();
  const stone = lin(0x8d929c);
  const stoneDark = lin(0x5c6069);
  const wood = lin(0xa0612f);
  const woodDark = lin(0x6b3d1d);
  const c = new THREE.Color();
  // The plinth runs well below ground, so the house sits right on a slope.
  b.add(new THREE.BoxGeometry(9, 6.2, 7.2), (p) => c.copy(stoneDark).lerp(stone, 0.55 + 0.45 * Math.sin(p.x * 3.1 + Math.round(p.y * 2.2) * 1.7)), at(0, -1.1, 0));
  b.add(new THREE.BoxGeometry(8.6, 3.4, 6.8), (p) => c.copy(woodDark).lerp(wood, 0.5 + 0.5 * Math.sin(p.y * 9)), at(0, 3.7, 0));
  // Balcony across the front, on brackets, with a carved rail.
  b.add(new THREE.BoxGeometry(9.2, 0.2, 1.4), woodDark, at(0, 3.0, 4.1));
  for (let k = -4; k <= 4; k++) b.add(new THREE.BoxGeometry(0.12, 0.9, 0.12), wood, at(k * 1.1, 3.55, 4.72));
  b.add(new THREE.BoxGeometry(9.2, 0.14, 0.18), woodDark, at(0, 4.0, 4.72));
  b.add(new THREE.BoxGeometry(9.2, 0.08, 1.4), SNOW, at(0, 3.14, 4.1));
  // Roof: two broad slabs with a fat layer of snow, and a gable under them.
  for (const s of [-1, 1]) {
    b.add(new THREE.BoxGeometry(10.6, 0.3, 5.0), woodDark, at(0, 6.55, s * 2.0, s * 0.56, 0, 0));
    b.add(new THREE.BoxGeometry(10.8, 0.6, 5.0), SNOW, at(0, 6.95, s * 2.05, s * 0.56, 0, 0));
  }
  b.add(new THREE.CylinderGeometry(3.4, 3.4, 8.6, 3).rotateZ(Math.PI / 2), wood, at(0, 5.85, 0, Math.PI / 6, 0, 0, [1, 0.62, 1.02]));
  b.add(new THREE.BoxGeometry(1.0, 2.6, 1.0), stone, at(-2.6, 8.0, -0.9));
  b.add(new THREE.BoxGeometry(1.2, 0.32, 1.2), SNOW, at(-2.6, 9.4, -0.9));
  // Green shutters by every lit window.
  for (const x of [-2.8, 0, 2.8]) {
    glow.add(new THREE.BoxGeometry(1.1, 1.2, 0.08), 0xffb13d, at(x, 3.8, 3.42), 2.3);
    for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.42, 1.3, 0.1), 0x2f6b3a, at(x + s * 0.8, 3.8, 3.44));
  }
  for (const x of [-2.2, 2.2]) glow.add(new THREE.BoxGeometry(1.1, 1.1, 0.08), 0xffb13d, at(x, 3.8, -3.42), 2.3);
  glow.add(new THREE.BoxGeometry(1.4, 1.0, 0.08), 0xffc866, at(0, 1.0, 3.62), 2.0);
  b.add(new THREE.BoxGeometry(1.3, 2.0, 0.12), woodDark, at(2.8, 1.1, 3.62));
  glow.add(new THREE.IcosahedronGeometry(0.2, 1), 0xffc866, at(3.8, 2.3, 3.75), 4);
  return { solid: b.geometry(), glow: glow.geometry() };
}

/** A box with softened edges. */
const soft = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);

/** Side outline (z forward, y up) pulled out sideways to `wide`, centred, edges eased. */
function slab(outline: [number, number][], wide: number, ease = 0.05): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: wide - ease * 2, bevelEnabled: ease > 0, bevelThickness: ease, bevelSize: ease, bevelOffset: -ease, bevelSegments: 2, curveSegments: 1 });
  // Drawn facing +X with depth along +Z: turn it to face +Z.
  return geo.translate(0, 0, ease - wide / 2).rotateY(-Math.PI / 2);
}

/** Piste basher, parked: raked glass cab forward on wide tracks, blade in front, tiller behind. Faces +Z. */
export function snowcatGeometry(): THREE.BufferGeometry {
  const b = new Build();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const red = lin(0xb3161f);
  const steel = lin(0x7d858f);
  const dark = lin(0x1b1d22);
  const glass = lin(0x16222f);
  // Snow lies on whatever faces up.
  const dusted = (base: THREE.Color) => (p: THREE.Vector3, n: THREE.Vector3) => (n.y > 0.8 && rnd(Math.round(p.x * 3) * 7 + Math.round(p.z * 3)) > 0.25 ? lin(SNOW, 0.95) : base);
  for (const s of [-1, 1]) {
    // Track: a belt round five wheels, raked up at both ends, with a bar across every link.
    const belt: [number, number][] = [[-2.35, 0.62], [-1.95, 0.06], [1.9, 0.06], [2.45, 0.68], [2.2, 1.04], [-2.1, 1.0]];
    b.add(slab(belt, 1.12, 0.03).translate(s * 1.42, 0, 0), dark);
    for (let i = 0; i < belt.length; i++) {
      const [z0, y0] = belt[i]!;
      const [z1, y1] = belt[(i + 1) % belt.length]!;
      const n = Math.max(1, Math.round(Math.hypot(z1 - z0, y1 - y0) / 0.3));
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n;
        b.add(new THREE.BoxGeometry(1.2, 0.09, 0.07), steel, at(s * 1.42, y0 + (y1 - y0) * u, z0 + (z1 - z0) * u, -Math.atan2(y1 - y0, z1 - z0)));
      }
    }
    for (const z of [-1.75, -0.9, 0, 0.9, 1.8]) {
      b.add(new THREE.CylinderGeometry(0.37, 0.37, 0.1, 18).rotateZ(Math.PI / 2), dark, at(s * 2.0, 0.52, z));
      b.add(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14).rotateZ(Math.PI / 2), steel, at(s * 2.0, 0.52, z));
    }
    // Mudguard, steps, mirror and lights on this side.
    b.add(soft(1.16, 0.09, 3.9, 0.04), dusted(red), at(s * 1.42, 1.2, -0.1));
    b.beam(V(s * 1.12, 2.55, 1.55), V(s * 1.5, 2.6, 1.75), 0.05, dark);
    b.add(soft(0.1, 0.42, 0.24, 0.04), dark, at(s * 1.55, 2.55, 1.76));
    b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12).rotateX(Math.PI / 2), 0xfff1d0, at(s * 0.72, 1.55, 2.12), 2.4);
    b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12).rotateX(Math.PI / 2), 0xfff1d0, at(s * 0.7, 3.12, 1.32), 2.4);
  }
  b.add(soft(1.9, 0.75, 4.1, 0.08), dark, at(0, 0.92, -0.05));
  // Cab: one outline from the side, glass set into it all round.
  b.add(slab([[0.05, 1.25], [2.05, 1.25], [2.12, 1.72], [1.42, 3.0], [0.15, 3.0]], 2.1, 0.09), dusted(red));
  b.add(slab([[0.28, 1.95], [1.86, 1.95], [1.34, 2.84], [0.3, 2.84]], 2.14, 0.02), glass);
  b.add(new THREE.BoxGeometry(1.78, 1.18, 0.05), glass, at(0, 2.33, 1.79, -0.5));
  b.beam(V(-0.55, 1.86, 2.1), V(-0.1, 2.5, 1.76), 0.035, dark);
  b.add(soft(2.0, 0.16, 1.5, 0.07), lin(SNOW, 0.95), at(0, 3.07, 0.75));
  b.add(soft(1.5, 0.1, 0.12, 0.04), dark, at(0, 3.12, 1.3));
  b.add(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 10), 0xffa41f, at(0.6, 3.24, 0.35), 2.2);
  // Engine deck behind, with louvres, a rail and an exhaust.
  b.add(slab([[-2.25, 1.25], [0.05, 1.25], [0.05, 2.15], [-1.9, 1.95], [-2.25, 1.7]], 1.95, 0.08), dusted(red));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.04, 0.05, 0.95), dark, at(s * 0.98, 1.45 + i * 0.1, -1.0));
  b.add(new THREE.CylinderGeometry(0.07, 0.07, 0.85, 10), steel, at(-0.7, 2.4, -0.35));
  for (const s of [-1, 1]) b.beam(V(s * 0.85, 2.0, -1.8), V(s * 0.85, 2.5, -1.75), 0.05, dark);
  b.beam(V(-0.85, 2.5, -1.75), V(0.85, 2.5, -1.75), 0.05, dark);
  // Blade: a hollow curve with side wings, on two arms and two rams.
  const curve = Array.from({ length: 7 }, (_, i) => { const u = i / 6; return V(0, 0.08 + u * 1.15, 3.2 - Math.sin(u * Math.PI) * 0.2 + u * 0.08); });
  for (let i = 0; i < 6; i++) {
    const p = curve[i]!;
    const q = curve[i + 1]!;
    const lean = Math.atan2(q.z - p.z, q.y - p.y);
    const paint = i < 1 ? steel : i > 4 ? lin(0xe0a21a) : red;
    b.add(new THREE.BoxGeometry(3.5, p.distanceTo(q) + 0.02, 0.07), paint, at(0, (p.y + q.y) / 2, (p.z + q.z) / 2, lean));
    for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.75, p.distanceTo(q) + 0.02, 0.07), paint, at(s * 2.05, (p.y + q.y) / 2, (p.z + q.z) / 2 + 0.16, lean, -s * 0.45));
  }
  for (const s of [-1, 1]) {
    b.beam(V(s * 0.75, 0.75, 1.7), V(s * 0.95, 0.5, 3.0), 0.17, dark);
    b.beam(V(s * 0.4, 1.15, 1.9), V(s * 0.5, 0.95, 3.0), 0.09, steel);
  }
  // Tiller: drum under a hood, and the comb that leaves the corduroy.
  for (const s of [-1, 1]) b.beam(V(s * 0.6, 1.0, -2.0), V(s * 0.7, 0.7, -2.95), 0.15, dark);
  b.add(new THREE.CylinderGeometry(0.42, 0.42, 4.1, 14, 1, false, 0, Math.PI * 2).rotateZ(Math.PI / 2), dusted(dark), at(0, 0.5, -3.1));
  b.add(soft(4.2, 0.1, 0.75, 0.04), dusted(red), at(0, 0.86, -3.15, 0.15));
  b.add(new THREE.BoxGeometry(4.2, 0.05, 0.75), dark, at(0, 0.16, -3.7, -0.12));
  return b.geometry();
}

/** Wooden ski rack with skis and poles leaning on it. Faces +Z. */
export function rackGeometry(): THREE.BufferGeometry {
  const b = new Build();
  const wood = 0x7a4d2b;
  for (const x of [-1.35, 1.35]) b.add(new THREE.BoxGeometry(0.14, 1.4, 0.14), wood, at(x, 0.5, 0));
  b.add(new THREE.BoxGeometry(2.9, 0.12, 0.16), wood, at(0, 1.15, 0));
  b.add(new THREE.BoxGeometry(2.9, 0.12, 0.16), wood, at(0, 0.25, 0));
  b.add(new THREE.BoxGeometry(2.95, 0.07, 0.24), SNOW, at(0, 1.24, 0));
  const skis = [0xe3273a, 0x1f7fe0, 0xffb81f, 0x22b573, 0xf4f6fa, 0x8a3ffc];
  for (let k = 0; k < 6; k++) {
    const x = -1.1 + k * 0.44;
    for (const o of [-0.06, 0.06]) b.add(new THREE.BoxGeometry(0.08, 1.75, 0.025), skis[k]!, at(x + o, 0.78, 0.28, -0.22, 0, 0));
  }
  for (const x of [0.9, 1.05]) b.add(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 4), 0x22242c, at(x, 0.62, 0.22, -0.18, 0, 0.05));
  return b.geometry();
}

/** Three balls of snow, a carrot, a scarf and a hat. Faces +Z. */
export function snowmanGeometry(): THREE.BufferGeometry {
  const b = new Build();
  const snow = lin(0xf4f8ff);
  const shade = lin(0xc9dcf5);
  const c = new THREE.Color();
  const ball = (r: number, y: number) => b.add(new THREE.IcosahedronGeometry(r, 2), (_p, n) => c.copy(shade).lerp(snow, 0.5 + 0.5 * n.y), at(0, y, 0), 1, true);
  ball(0.62, 0.45);
  ball(0.46, 1.28);
  ball(0.33, 1.92);
  b.add(new THREE.ConeGeometry(0.06, 0.38, 6).rotateX(Math.PI / 2), 0xff7a1a, at(0, 1.92, 0.48));
  for (const x of [-0.11, 0.11]) b.add(new THREE.IcosahedronGeometry(0.045, 0), 0x14161e, at(x, 2.02, 0.29));
  for (const y of [1.15, 1.33, 1.5]) b.add(new THREE.IcosahedronGeometry(0.05, 0), 0x14161e, at(0, y, 0.45));
  b.add(new THREE.TorusGeometry(0.3, 0.07, 5, 14), 0xe3273a, at(0, 1.66, 0, Math.PI / 2, 0, 0));
  b.add(new THREE.BoxGeometry(0.14, 0.5, 0.05), 0xe3273a, at(0.18, 1.45, 0.3, 0, 0, 0.2));
  b.add(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 12), 0x14161e, at(0, 2.2, 0));
  b.add(new THREE.CylinderGeometry(0.22, 0.24, 0.38, 12), 0x14161e, at(0, 2.42, 0));
  for (const s of [-1, 1]) b.beam(new THREE.Vector3(s * 0.4, 1.35, 0), new THREE.Vector3(s * 1.0, 1.7, 0.05), 0.05, 0x4e2d1a);
  return b.geometry();
}

/** Trail sign: a post carrying arrow boards for the green, blue and black runs. Faces +Z. */
export function signGeometry(): THREE.BufferGeometry {
  const b = new Build();
  for (let k = 0; k < 6; k++) b.add(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), k % 2 ? 0x14161e : 0xffc21f, at(0, 0.25 + k * 0.5, 0));
  const marks = [0x22b573, 0x1f6fe0, 0x14161e];
  marks.forEach((tint, k) => {
    const y = 2.55 - k * 0.48;
    const dir = k % 2 ? -1 : 1;
    b.add(new THREE.BoxGeometry(1.3, 0.38, 0.06), 0xf4f6fa, at(dir * 0.6, y, 0.06));
    b.add(new THREE.ConeGeometry(0.19, 0.3, 3).rotateZ((-dir * Math.PI) / 2), 0xf4f6fa, at(dir * 1.38, y, 0.06, 0, 0, 0, [1, 1, 0.3]));
    // Circle for green, square for blue, diamond for black.
    const shape = k === 0 ? new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12).rotateX(Math.PI / 2) : new THREE.BoxGeometry(0.22, 0.22, 0.04);
    b.add(shape, tint, at(dir * 0.25, y, 0.1, 0, 0, k === 2 ? Math.PI / 4 : 0));
    b.add(new THREE.BoxGeometry(0.6, 0.06, 0.04), 0x5a6070, at(dir * 0.75, y, 0.1));
  });
  b.add(new THREE.BoxGeometry(1.5, 0.1, 0.24), SNOW, at(0, 2.82, 0.06));
  return b.geometry();
}

/** Three tall flags in a row along local X, cloth bent by the wind. */
export function flagsGeometry(): THREE.BufferGeometry {
  const b = new Build();
  const cloth = [
    [0xe3273a, 0xf4f6fa],
    [0x1f6fe0, 0xffc21f],
    [0x22b573, 0xf4f6fa],
  ];
  cloth.forEach(([a, c], k) => {
    const x = (k - 1) * 1.6;
    const tall = 6 + (k === 1 ? 0.6 : 0);
    b.add(new THREE.CylinderGeometry(0.05, 0.07, tall, 6), 0xd9dde4, at(x, tall / 2, 0));
    b.add(new THREE.IcosahedronGeometry(0.09, 0), 0xd9dde4, at(x, tall + 0.05, 0));
    for (let i = 0; i < 4; i++) {
      const wave = Math.sin(i * 1.3 + k) * 0.18;
      b.add(new THREE.BoxGeometry(0.42, 0.95, 0.02), i % 2 ? c! : a!, at(x + 0.23 + i * 0.4, tall - 0.55, wave, 0, wave * 1.5, 0));
    }
  });
  return b.geometry();
}

/** Six metres of orange race netting on posts, running along local X. */
export function fenceGeometry(): THREE.BufferGeometry {
  const b = new Build();
  const net = lin(0xff5a1f);
  const dark = lin(0xc23a12);
  const c = new THREE.Color();
  for (const x of [-3, 0, 3]) b.add(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 5), 0x2a2c33, at(x, 0.65, 0));
  b.add(new THREE.BoxGeometry(6, 1.05, 0.03), (p) => c.copy(Math.round(p.y * 7) % 2 ? net : dark), at(0, 0.72, 0));
  b.add(new THREE.BoxGeometry(6, 0.05, 0.05), 0xf4f6fa, at(0, 1.28, 0));
  return b.geometry();
}

/** A race banner on two posts, along local X: navy with a red stripe and white blocks. */
export function bannerGeometry(): THREE.BufferGeometry {
  const b = new Build();
  for (const x of [-2.6, 2.6]) b.add(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), 0x2a2c33, at(x, 1.0, 0));
  b.add(new THREE.BoxGeometry(5.2, 1.1, 0.05), 0x1c2f66, at(0, 1.55, 0));
  b.add(new THREE.BoxGeometry(5.2, 0.18, 0.06), 0xe3273a, at(0, 1.08, 0));
  for (let k = -2; k <= 2; k++) b.add(new THREE.BoxGeometry(0.62, 0.36, 0.07), k % 2 ? 0xffc21f : 0xf4f6fa, at(k * 0.95, 1.68, 0));
  return b.geometry();
}

/** A slalom gate: two poles and a panel between them, along local X. */
export function slalomGeometry(tint: number): THREE.BufferGeometry {
  const b = new Build();
  for (const x of [-0.8, 0.8]) b.add(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 5), tint, at(x, 0.85, 0));
  b.add(new THREE.BoxGeometry(1.6, 0.7, 0.02), tint, at(0, 1.4, 0));
  b.add(new THREE.BoxGeometry(1.2, 0.12, 0.03), 0xf4f6fa, at(0, 1.4, 0));
  return b.geometry();
}

export type Kind = 'chalet' | 'snowcat' | 'rack' | 'snowman' | 'sign' | 'flags' | 'fence' | 'banner' | 'gateRed' | 'gateBlue';

/** How many of each kind one chunk can hold, at most. */
export const PER_CHUNK: Record<Kind, number> = { chalet: 1, snowcat: 1, rack: 2, snowman: 2, sign: 1, flags: 2, fence: 20, banner: 4, gateRed: 3, gateBlue: 3 };

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const sc = new THREE.Vector3(1, 1, 1);
const e = new THREE.Euler();

/** Sideways drift of the run per metre downhill. */
const drift = (s: number) => (trackCenter(s + 1) - trackCenter(s - 1)) / 2;

/** Whether the bank on `side` at `s` is plain snow we can build on. */
function quietBank(s: number, side: number): boolean {
  if (s < 0 || tunnelAt(s, 60) || crevasseNear(s - 12, 24) || canyonAt(s) > 0.02) return false;
  if (cliffAt(s, side) > 0.05) return false;
  if (sectionAt('routes', s, 40, 70) || sectionAt('leap', s, 40, 40) || sectionAt('drop', s, 20, 30) || sectionAt('ravine', s, 20, 20)) return false;
  return !peakNear(s, 25, 25);
}

const up = new THREE.Vector3(0, 1, 0);
const lean = new THREE.Vector3();
const tip = new THREE.Quaternion();

/** The turn from level to the slope under a square `foot` metres each way, and the height its middle rests at. */
function lay(x: number, s: number, foot: number, spot: THREE.Vector3, sink: number): THREE.Quaternion {
  const h = (dx: number, dz: number) => rimHeight(x + dx * foot, -s + dz * foot);
  const [a, b, c, d] = [h(-1, -1), h(1, -1), h(-1, 1), h(1, 1)];
  lean.set((a + c - b - d) / (4 * foot), 1, (a + b - c - d) / (4 * foot)).normalize();
  spot.y = (a + b + c + d + 2 * rimHeight(x, -s)) / 6 - sink;
  return tip.setFromUnitVectors(up, lean);
}

/** Room around a spot, clear of every tree and rock. */
const clear = (x: number, s: number, r: number, obstacles: Obstacle[]) => obstacles.every((o) => o.type === 'log' || Math.hypot(o.x - x, -o.z - s) > r + o.r);

/** A stretch of race fencing: the start, the run in to the finish, and the odd stretch between. */
function fenced(c: number, s: number): boolean {
  if (!isRace()) return false;
  if (s < 170 || s > course.length - 220) return s < course.length + 20;
  return rnd(c * 5.3 + 0.7) < 0.16;
}

/**
 * Lays out the dressing for one chunk. `cabinSide` is the bank the World already put a cabin on (0 for none), so a
 * chalet never lands on top of it. `lite` trims the small clutter.
 */
export function dressChunk(c: number, obstacles: Obstacle[], cabinSide: number, lite: boolean, put: (kind: Kind, m: THREE.Matrix4) => void) {
  if (c < 0) return;
  const base = c * CHUNK_LEN;
  // `foot` is half the length of a long flat base: those lie on the slope the way it runs, not level and half buried.
  const place = (kind: Kind, x: number, s: number, yaw: number, sink = 0, foot = 0) => {
    // The gold line is a promise: wherever it swings out wide, the dressing makes way.
    if (Math.abs(x - lineX(s)) < 6) return;
    // Hidden lanes stay hidden, and clear: nothing stands in one or its walls.
    if (inLane(x, s, 9) || laneHole(x, s) > 0) return;
    const route = routeAt(s, 10);
    if (route && Math.abs(x - laneX(route, s)) < LANE + 14) return;
    p.set(x, rimHeight(x, -s) - sink, -s);
    q.setFromEuler(e.set(0, yaw, 0));
    if (foot) q.premultiply(lay(x, s, foot, p, sink));
    put(kind, m.compose(p, q, sc));
  };
  // Facing the run from either bank: +Z turned to point at the middle.
  const faceRun = (side: number) => -side * (Math.PI / 2);

  // A chalet with its ski rack, snowman and flags, on a quiet bank.
  if (rnd(c * 2.7 + 0.1) < (lite ? 0.3 : 0.45)) {
    const side = cabinSide !== 0 ? -cabinSide : rnd(c * 4.4) < 0.5 ? -1 : 1;
    for (let tries = 0; tries < 3; tries++) {
      const s = base + (0.2 + rnd(c * 6.1 + tries) * 0.6) * CHUNK_LEN;
      if (!quietBank(s, side)) continue;
      const out = halfAt(s) + 23 + rnd(c * 3.9 + tries) * 7;
      const x = trackCenter(s) + side * out;
      if (!clear(x, s, 6.5, obstacles)) continue;
      place('chalet', x, s, faceRun(side) + (rnd(c * 8.1) - 0.5) * 0.3, 0.2);
      const rx = trackCenter(s + 5) + side * (out - 6.5);
      if (clear(rx, s + 5, 1.8, obstacles)) place('rack', rx, s + 5, faceRun(side), 0.04, 1.2);
      if (!lite) {
        const mx = trackCenter(s - 6) + side * (out - 7.5);
        if (clear(mx, s - 6, 1.2, obstacles)) place('snowman', mx, s - 6, faceRun(side) + 0.4, 0.1);
        const fx = trackCenter(s + 9) + side * (out - 2);
        if (clear(fx, s + 9, 3, obstacles)) place('flags', fx, s + 9, faceRun(side) + Math.PI / 2, 0.2);
      }
      break;
    }
  }

  // A snowcat parked up on the bank, nose downhill, settled to the slope.
  if (rnd(c * 9.7 + 0.3) < 0.24) {
    const side = rnd(c * 1.3 + 0.5) < 0.5 ? -1 : 1;
    const s = base + (0.15 + rnd(c * 2.1) * 0.7) * CHUNK_LEN;
    const x = trackCenter(s) + side * (halfAt(s) + 5.5 + rnd(c * 7.3) * 2.5);
    if (quietBank(s, side) && clear(x, s, 3.5, obstacles)) {
      place('snowcat', x, s, Math.PI - Math.atan(drift(s)) + (rnd(c) - 0.5) * 0.4, 0.07, 2.1);
    }
  }

  // One trail sign a chunk, alternating banks, right at the edge of the run.
  if (!lite || c % 2 === 0) {
    const s = base + 32;
    const side = c % 2 ? 1 : -1;
    const x = trackCenter(s) + side * (halfAt(s) + 2.4);
    if (quietBank(s, side) && clear(x, s, 0.8, obstacles)) place('sign', x, s, -Math.atan(drift(s)), 0.2);
  }

  // A snowman on its own here and there.
  if (!lite && rnd(c * 3.3 + 0.9) < 0.22) {
    const side = rnd(c * 6.6) < 0.5 ? -1 : 1;
    const s = base + rnd(c * 5.5) * CHUNK_LEN;
    const x = trackCenter(s) + side * (halfAt(s) + 4 + rnd(c * 2.9) * 2.5);
    if (quietBank(s, side) && clear(x, s, 1, obstacles)) place('snowman', x, s, faceRun(side) + (rnd(c * 1.1) - 0.5), 0.1);
  }

  // Race fencing and banners at the start, the finish and in the odd stretch between. Lakes keep their own markers.
  const fence = fenced(c, base + CHUNK_LEN / 2) && (!lite || base < 170 || base > course.length - 220);
  if (fence) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 10; k++) {
        const s = base + 3 + k * 6;
        if (s > course.length + 20 || lakeAt(s) > 0 || !quietBank(s, side)) continue;
        const x = trackCenter(s) + side * (halfAt(s) + 0.9);
        const yaw = Math.atan2(1, drift(s));
        if (k % 5 === 2) place('banner', trackCenter(s) + side * (halfAt(s) + 1.6), s, yaw, 0.05);
        else place('fence', x, s, yaw, 0.05);
      }
    }
  }

  // A slalom training lane down one bank: red and blue gates in turn, just outside the corduroy.
  if (!fence && rnd(c * 7.9 + 0.2) < 0.2) {
    const side = rnd(c * 4.1 + 0.6) < 0.5 ? -1 : 1;
    for (let k = 0; k < 5; k++) {
      const s = base + 6 + k * 11;
      if (lakeAt(s) > 0 || sectionAt('bends', s, 10, 10) || !quietBank(s, side)) continue;
      const x = trackCenter(s) + side * (halfAt(s) + 2.4 + (k % 2) * 2.2);
      if (!clear(x, s, 1, obstacles)) continue;
      place(k % 2 ? 'gateBlue' : 'gateRed', x, s, Math.atan2(-drift(s), 1), 0.1);
    }
  }
}

/** Lamplight in the starter's window, flags behind the hut and a pair at the edge of the run. */
function dressStart(l: Layers, s: number, side: number, hut: THREE.Matrix4) {
  // Warm at the bottom where the lamp stands, dimmer toward the rafters.
  const low = new THREE.Color(0xffb45a).multiplyScalar(1.5);
  const high = new THREE.Color(0x7a3c14);
  for (let k = 0; k < 6; k++) {
    const [x0, x1] = [-1.5 + k * 0.4, -1.1 + k * 0.4];
    const at0 = (x: number, y: number) => new THREE.Vector3(x, y, 2.225).applyMatrix4(hut);
    const a = low.clone().multiplyScalar(0.7 + rnd(k * 3.1) * 0.5);
    l.glow.tri(at0(x0, 1.3), at0(x1, 1.3), at0(x0, 2.4), a, a, high).tri(at0(x1, 1.3), at0(x1, 2.4), at0(x0, 2.4), a, high, high);
  }
  for (let k = 0; k < 3; k++) {
    const fs = s - 7 - k * 2.6;
    const fx = trackCenter(fs) + side * (halfAt(fs) + 3.4);
    stand(l, (['flag_red', 'flag_white', 'flag_navy'] as const)[k]!, at(fx, rimHeight(fx, -fs) - 0.1, -fs));
  }
  for (const sd of [-1, 1]) {
    const bs = s + 6;
    const bx = trackCenter(bs) + sd * (halfAt(bs) + 1.6);
    stand(l, sd < 0 ? 'flag_red' : 'flag_navy', at(bx, rimHeight(bx, -bs) - 0.1, -bs, 0, 0, 0, 1.15));
  }
}

/** Timber start house by the start line, with its clock, flags and banners. */
export function buildStartHouse(mats: Materials, s: number): THREE.Group {
  const l = layers();
  const side = -1;
  const x = trackCenter(s) + side * (halfAt(s) + 6.5);
  const y = rimHeight(x, -s);
  const mt = at(x, y, -s, 0, -side * (Math.PI / 2), 0);
  if (stand(l, 'start_hut', mt)) {
    dressStart(l, s, side, mt);
    return assemble(l, mats);
  }
  const part = (geo: THREE.BufferGeometry, tint: number, lx: number, ly: number, lz: number, rx = 0) => l.solid.add(geo, tint, mt.clone().multiply(at(lx, ly, lz, rx)));
  part(new THREE.BoxGeometry(6, 6, 4.6), 0x8a5a34, 0, 1.4, 0);
  part(new THREE.BoxGeometry(6.4, 0.6, 5.2), 0x4e2d1a, 0, 4.6, 0);
  for (const sd of [-1, 1]) {
    part(new THREE.BoxGeometry(7.2, 0.28, 3.2), 0x4e2d1a, 0, 5.6, sd * 1.3, sd * 0.5);
    part(new THREE.BoxGeometry(7.4, 0.5, 3.2), SNOW, 0, 5.85, sd * 1.35, sd * 0.5);
  }
  // A wide window onto the run, and the race clock over the door.
  l.glow.add(new THREE.BoxGeometry(4.2, 1.4, 0.08), 0xffc866, mt.clone().multiply(at(0, 2.6, 2.34)), 1.8);
  part(new THREE.BoxGeometry(3.4, 1.1, 0.3), 0x14161e, 0, 4.0, 2.5);
  for (let k = -3; k <= 3; k++) if (k) l.glow.add(new THREE.BoxGeometry(0.32, 0.6, 0.06), 0xff6a1f, mt.clone().multiply(at(k * 0.42, 4.0, 2.68)), 2.6);
  // Flags behind, and a pair of banners at the run's edge.
  const fx = trackCenter(s - 8) + side * (halfAt(s - 8) + 4);
  for (let k = 0; k < 4; k++) {
    const px = fx + side * k * 1.6;
    const fy = rimHeight(px, s - 8);
    l.solid.add(new THREE.CylinderGeometry(0.05, 0.07, 7, 6), 0xd9dde4, at(px, fy + 3.5, -(s - 8)));
    l.ice.add(new THREE.BoxGeometry(1.5, 1, 0.03), [0xe3273a, 0x1f6fe0, 0xffc21f, 0x22b573][k]!, at(px + 0.8, fy + 6.4, -(s - 8)));
  }
  for (const sd of [-1, 1]) {
    const bx = trackCenter(s + 6) + sd * (halfAt(s + 6) + 1.5);
    const by = rimHeight(bx, -(s + 6));
    l.solid.add(new THREE.BoxGeometry(0.12, 3.2, 0.12), 0x2a2c33, at(bx, by + 1.3, -(s + 6)));
    l.solid.add(new THREE.BoxGeometry(0.2, 1.6, 3.2), 0x1c2f66, at(bx, by + 2.2, -(s + 6) - 1.6));
    l.glow.add(new THREE.BoxGeometry(0.24, 0.26, 3.2), 0xffb81f, at(bx, by + 1.6, -(s + 6) - 1.6), 1.6);
  }
  return assemble(l, mats);
}

/** A grandstand by the finish with a crowd in it, under a roof, and a big timing screen. */
export function buildGrandstand(mats: Materials, s: number): THREE.Group {
  const l = layers();
  const side = 1;
  const at0 = s - 14;
  const x = trackCenter(at0) + side * (halfAt(at0) + 7);
  const y = rimHeight(x, -at0);
  const yaw = -side * (Math.PI / 2) + Math.atan(drift(at0));
  const mt = at(x, y, -at0, 0, yaw, 0);
  const art = raceArt();
  if (art && stand(l, 'grandstand', mt)) {
    const g = assemble(l, mats);
    const people = new THREE.Mesh(crowdGeometry(s).applyMatrix4(mt), art.kit.crowd);
    people.receiveShadow = true;
    g.add(people);
    return g;
  }
  const part = (geo: THREE.BufferGeometry, tint: number | THREE.Color, lx: number, ly: number, lz: number, gain = 1) => (gain > 1 ? l.glow : l.solid).add(geo, tint, mt.clone().multiply(at(lx, ly, lz)), gain);
  // Stepped rows rising away from the run (local -Z), dug into the bank.
  for (let r = 0; r < 5; r++) {
    part(new THREE.BoxGeometry(18, 1.2 + r * 0.9, 1.4), 0x6a707c, 0, -0.6 + (1.2 + r * 0.9) / 2, 1.6 - r * 1.4);
    part(new THREE.BoxGeometry(18, 0.12, 1.4), r % 2 ? 0x1f6fe0 : 0xe3273a, 0, r * 0.9 + 0.66, 1.6 - r * 1.4);
  }
  const shirts = [0xe3273a, 0x1f7fe0, 0xffb81f, 0x22b573, 0xf4f6fa, 0x8a3ffc, 0xff5a1f, 0x14161e];
  const faces = [0xf1c7a1, 0xc68a5e, 0x8d5a3b];
  for (let r = 0; r < 5; r++) {
    for (let k = 0; k < 16; k++) {
      const n = s + r * 31 + k * 7.7;
      if (rnd(n) < 0.25) continue;
      const lx = -8 + k + (rnd(n + 1) - 0.5) * 0.5;
      const ly = r * 0.9 + 0.72;
      const lz = 1.6 - r * 1.4;
      part(new THREE.BoxGeometry(0.5, 0.7, 0.35), shirts[Math.floor(rnd(n + 2) * shirts.length)]!, lx, ly + 0.35, lz);
      part(new THREE.IcosahedronGeometry(0.17, 0), faces[Math.floor(rnd(n + 3) * faces.length)]!, lx, ly + 0.9, lz);
      if (rnd(n + 4) < 0.25) part(new THREE.BoxGeometry(0.08, 0.6, 0.08), shirts[Math.floor(rnd(n + 5) * shirts.length)]!, lx + 0.25, ly + 1.2, lz);
    }
  }
  // Roof on four posts, snow on top.
  for (const lx of [-8.8, 8.8]) for (const lz of [-5.6, 2.4]) part(new THREE.BoxGeometry(0.25, 7.5, 0.25), 0x2a2c33, lx, 3.1, lz);
  part(new THREE.BoxGeometry(18.6, 0.3, 8.6), 0x1c2f66, 0, 6.9, -1.6);
  part(new THREE.BoxGeometry(18.8, 0.4, 8.8), SNOW, 0, 7.2, -1.6);
  part(new THREE.BoxGeometry(18.6, 0.8, 0.12), 0xe3273a, 0, 6.5, 2.5);
  // Timing screen at the end of the stand nearest the line.
  part(new THREE.BoxGeometry(0.3, 4, 0.3), 0x2a2c33, -10.5, 1.5, 1);
  part(new THREE.BoxGeometry(4.4, 2.4, 0.3), 0x14161e, -10.5, 4.6, 1);
  part(new THREE.BoxGeometry(4.0, 2.0, 0.06), new THREE.Color(0x2f9cff), -10.5, 4.6, 1.17, 1.4);
  return assemble(l, mats);
}
