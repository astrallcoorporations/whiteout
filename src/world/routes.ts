import * as THREE from 'three';
import { rimHeight, trackCenter, zoneAt, type Ramp } from '../terrain';
import { CAVE_ROOF, KICKER_HEIGHT, KICKER_LEN, LANE, laneX, type Shortcut } from '../shortcuts';
import { zoneOf } from '../zones';
import { Build, at, rnd, wobble } from './build';
import { addRamp, type Materials } from './features';

/**
 * Scenery for the hidden lanes on the endless run.
 *
 * The tell is the same on every lane and used nowhere else: floating blue diamonds. A pair on tall ice posts marks a
 * lane's mouth, and small ones line its edges. A kicker, a ledge and an ice curtain each carry the same diamonds.
 */
export const TELL = 0x3d7bff;
const TELL_CORE = 0xbfd8ff;

interface Layers {
  solid: Build;
  ice: Build;
  glow: Build;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function assemble(l: Layers, mats: Materials): THREE.Group {
  const g = new THREE.Group();
  for (const k of ['solid', 'ice', 'glow'] as const) {
    if (!l[k].triangles) continue;
    const mesh = new THREE.Mesh(l[k].geometry(), mats[k]);
    mesh.receiveShadow = k !== 'glow';
    mesh.castShadow = k === 'solid';
    g.add(mesh);
  }
  return g;
}

/** The kicker of a kicker lane, as a ramp the usual ramp scenery can draw. */
export function kickerRamp(r: Shortcut): Ramp {
  return {
    id: -1 - r.act,
    x: laneX(r, r.lip),
    lip: r.lip,
    len: KICKER_LEN,
    height: KICKER_HEIGHT,
    big: false,
  };
}

/** One floating diamond. */
function diamond(l: Layers, x: number, y: number, s: number, size: number) {
  l.glow.add(
    new THREE.OctahedronGeometry(size, 0),
    TELL,
    at(x, y, -s, 0, s * 0.7, 0, [1, 1.6, 1]),
    2.6,
  );
  l.glow.add(
    new THREE.OctahedronGeometry(size * 0.45, 0),
    TELL_CORE,
    at(x, y, -s, 0, s * 0.7 + 0.4, 0, [1, 1.6, 1]),
    3.2,
  );
}

/** A tall ice post with a diamond on top: the mouth of a lane. */
function post(l: Layers, x: number, s: number, tall = 3.4) {
  const base = rimHeight(x, -s);
  l.ice.add(
    new THREE.CylinderGeometry(0.16, 0.28, tall, 6),
    0xbfe6ff,
    at(x, base + tall / 2 - 0.2, -s),
  );
  diamond(l, x, base + tall + 0.55, s, 0.42);
}

/** The first point along the lane where it has left the edge of the run. */
function mouthOf(r: Shortcut): number {
  for (let s = r.s0; s < r.s1; s += 0.5) {
    if (Math.abs(laneX(r, s) - trackCenter(s)) > (r.canyon ? 10 : 16) + 1) return s;
  }
  return r.enter;
}

export function buildRoute(r: Shortcut, mats: Materials, phone: boolean): THREE.Group {
  const l: Layers = { solid: new Build(), ice: new Build(), glow: new Build() };
  const curtain: Layers = { solid: new Build(), ice: new Build(), glow: new Build() };

  // Diamonds down both edges wherever the lane is off the run, so its line reads from a distance.
  const step = phone ? 18 : 12;
  for (let s = r.s0 + 8; s < r.s1 - 6; s += step) {
    const mid = laneX(r, s);
    if (Math.abs(mid - trackCenter(s)) < (r.canyon ? 10 : 16) + LANE * 0.5) continue;
    if (r.kind === 'cave' && s > r.curtain && s < r.caveEnd) continue;
    for (const side of [-1, 1]) {
      const x = mid + side * (LANE + 0.5);
      diamond(l, x, rimHeight(x, -s) + 1.1, s, 0.22);
    }
  }

  // The mouth.
  const mouth = r.kind === 'kicker' ? r.lip - KICKER_LEN - 6 : mouthOf(r);
  const mx = laneX(r, mouth);
  for (const side of [-1, 1]) post(l, mx + side * (LANE + 1), mouth);

  if (r.kind === 'kicker') addKicker(r, l);
  else if (r.kind === 'cliff') addLedge(r, l);
  else if (r.kind === 'cave') {
    addTube(r, l, phone);
    addCurtain(r, curtain);
  }

  const g = assemble(l, mats);
  if (r.kind === 'cave') {
    // Loose meshes, not a group, so the world can drop them like any other part.
    for (const mesh of [...assemble(curtain, mats).children]) {
      mesh.name = 'curtain';
      g.add(mesh);
    }
  }
  return g;
}

function addKicker(r: Shortcut, l: Layers) {
  const ramp = kickerRamp(r);
  addRamp(ramp, l);
  // Broken rock either side of the snowed-over hump in the lane's mouth: deep, rough going for anyone who rides it.
  const rock = new THREE.Color(zoneOf(zoneAt(r.lip)).rock);
  for (let k = 0; k < 9; k++) {
    const s = r.lip + 11 + k * 2;
    const side = k % 2 ? 1 : -1;
    const x = laneX(r, s) + side * (LANE + 0.8 + rnd(k * 3.3 + r.act) * 1.4);
    const size = 0.9 + rnd(k * 5.1 + r.act) * 0.9;
    l.solid.add(
      new THREE.DodecahedronGeometry(size, 0),
      rock,
      at(x, rimHeight(x, -s) + size * 0.4, -s, rnd(k) * 3, rnd(k * 2) * 3, 0),
      1,
      true,
    );
  }
  for (let k = 0; k < 6; k++) {
    const s = r.lip + 13 + k * 2.6;
    const x = laneX(r, s) + (rnd(k * 7.7 + r.act) - 0.5) * LANE * 1.6;
    const size = 0.35 + rnd(k * 2.9) * 0.35;
    l.solid.add(
      new THREE.DodecahedronGeometry(size, 0),
      rock,
      at(x, rimHeight(x, -s) + size * 0.2, -s, rnd(k * 4) * 3, 0, rnd(k * 6) * 3),
      1,
      true,
    );
  }
  // Blue diamonds over the lip say this ramp goes somewhere different.
  for (const side of [-1, 0, 1])
    diamond(
      l,
      ramp.x + side * 3.2,
      rimHeight(ramp.x, -ramp.lip) + KICKER_HEIGHT + 2.2,
      ramp.lip,
      0.34,
    );
}

/** A cornice lip along the edge of the drop, lit along its length. */
function addLedge(r: Shortcut, l: Layers) {
  const s = r.ledge - 0.5;
  const mid = laneX(r, s);
  const top = rimHeight(mid, -s);
  for (let i = -5; i <= 5; i++) {
    const x = mid + i * (LANE / 5);
    const y = rimHeight(x, -s);
    l.ice.add(
      new THREE.BoxGeometry(LANE / 5 + 0.05, 0.35, 1.6),
      0xeaf6ff,
      at(x, y + 0.05, -s - 0.4, 0.08, 0, 0),
    );
    if (i % 2 === 0) diamond(l, x, top + 0.9, s, 0.2);
  }
  for (const side of [-1, 1]) post(l, mid + side * (LANE + 0.8), s, 2.6);
}

/** The ice tube: a ribbed arch over the lane from the curtain to the far end. */
function addTube(r: Shortcut, l: Layers, phone: boolean) {
  const zone = zoneOf(zoneAt(r.curtain));
  const rock = new THREE.Color(zone.rock).multiplyScalar(0.8);
  const pale = new THREE.Color(0xd8f3ff);
  const deep = new THREE.Color(0x4aa6e8);
  const half = LANE + 1.8;
  const parts = phone ? 8 : 12;
  const section = (s: number) => {
    const mid = laneX(r, s);
    const floor = rimHeight(mid, -s);
    const out: THREE.Vector3[] = [];
    for (let k = 0; k <= parts; k++) {
      const a = (k / parts) * Math.PI;
      const wob = 1 + wobble(s * 0.2, k * 0.7, 0.3) * 0.06;
      const x = mid + Math.cos(a) * half * wob;
      // Down at the sides the arch meets the walls, never floats over them.
      const y = Math.max(rimHeight(x, -s) - 0.3, floor + Math.sin(a) * CAVE_ROOF * wob - 0.4);
      out.push(v3(x, y, -s));
    }
    return out;
  };
  const tint = (p: THREE.Vector3) =>
    deep.clone().lerp(pale, 0.35 + Math.abs(wobble(p.x * 0.3, p.y * 0.2, p.z * 0.25)) * 0.65);
  const stepLen = 2.5;
  let prev = section(r.curtain);
  for (let s = r.curtain + stepLen; s <= r.caveEnd + 0.01; s += stepLen) {
    const next = section(s);
    for (let k = 0; k < parts; k++) {
      const a = prev[k]!;
      const b = prev[k + 1]!;
      const c = next[k]!;
      const d = next[k + 1]!;
      l.ice.tri(a, c, b, tint(a), tint(c), tint(b)).tri(b, c, d, tint(b), tint(c), tint(d));
    }
    // A lit rib every few metres, and icicles hanging off it.
    if (Math.round(s / stepLen) % 4 === 0) {
      for (let k = 1; k < parts; k++)
        l.glow.beam(next[k - 1]!, next[k]!, 0.14, k % 2 ? 0x7fd8ff : TELL, 1.5);
      for (let k = 2; k < parts - 1; k += 2) {
        const p = next[k]!;
        const len = 0.6 + rnd(s * 3.1 + k) * 1.4;
        l.ice.add(
          new THREE.ConeGeometry(0.16, len, 5),
          0xe6faff,
          at(p.x, p.y - len / 2, p.z, Math.PI, 0, 0),
        );
      }
    }
    prev = next;
  }
  // Rock framing the two portals.
  for (const s of [r.curtain, r.caveEnd]) {
    const ring = section(s);
    for (let k = 0; k < parts; k++) l.solid.beam(ring[k]!, ring[k + 1]!, 1.1, rock);
  }
}

/** A wall of ice across the mouth. Fast enough and you go straight through it. */
function addCurtain(r: Shortcut, l: Layers) {
  const s = r.curtain + 0.6;
  const mid = laneX(r, s);
  const floor = rimHeight(mid, -s);
  const count = 15;
  for (let i = 0; i < count; i++) {
    const u = (i / (count - 1)) * 2 - 1;
    const x = mid + u * (LANE + 1.2);
    const tall = Math.max(
      1.5,
      Math.sqrt(1 - u * u) * CAVE_ROOF * (0.85 + rnd(i * 4.4 + r.act) * 0.25),
    );
    const base = rimHeight(x, -s) - 0.2;
    const width = 0.75 + rnd(i * 1.3 + r.act) * 0.35;
    l.ice.add(
      new THREE.BoxGeometry(width, tall, 0.5),
      i % 2 ? 0xbfeaff : 0x9fd8ff,
      at(
        x,
        base + tall / 2,
        -s + (rnd(i) - 0.5) * 0.3,
        0,
        (rnd(i * 2) - 0.5) * 0.3,
        (rnd(i * 5) - 0.5) * 0.08,
      ),
    );
  }
  // Cracks lit in the tell colour: this one breaks.
  for (let i = 0; i < 5; i++) {
    const x0 = mid + (rnd(i * 7 + r.act) - 0.5) * LANE * 1.4;
    const y0 = floor + 0.6 + rnd(i * 9) * 4;
    l.glow.beam(
      v3(x0, y0, -s + 0.3),
      v3(x0 + (rnd(i * 3) - 0.5) * 2.4, y0 + 0.8 + rnd(i * 5) * 1.6, -s + 0.3),
      0.09,
      TELL,
      2.2,
    );
  }
  diamond(l, mid, floor + CAVE_ROOF + 0.9, s, 0.42);
}

/** Show or hide a cave lane's ice curtain. */
export function showCurtain(g: THREE.Object3D, on: boolean): void {
  for (const o of g.children) if (o.name === 'curtain') o.visible = on;
}
