import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOWER_ARM, TOWER_TOP, raceArt, type RaceArt } from './alpine';
import {
  ICE_HALF,
  RIDGE_HALF,
  halfAt,
  ridgeShape,
  GATE_HALF,
  TRACK_HALF,
  TUNNEL_HALF,
  TUNNEL_ROOF,
  gatesOf,
  getCrevasse,
  chasmOf,
  bridgeHalf,
  bridgeX,
  BOSS_KICK_LEN,
  getRamp,
  onBridge,
  rampHeight,
  rimHeight,
  trackCenter,
  zoneAt,
  cableOf,
  RING,
  ringsOf,
  deckLine,
  DECK_HALF,
  roofAt,
  laneFloor,
  secretAt,
  secretPlan,
  SECRET_HALF,
  curtainS,
  SECRET_IN,
  SECRET_WALL,
  lakeShore,
  lineX,
  type Crevasse,
  type Ramp,
  type Section,
  type Tunnel,
} from '../terrain';
import { zoneOf } from '../zones';
import { PAD_HALF, PAD_LEN, type BoostPad } from '../boostSnow';
import { Build, at, rnd, wobble } from './build';
import { Dye, dyeMaterial, packedMaterial, type KitName } from './kit';
import { plainSheet } from './realism';

/** Shared by every structure. `glow` takes HDR vertex colours so it blooms. */
export class Materials {
  solid = builtMaterial();
  ice = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.05, side: THREE.DoubleSide });
  glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  cave = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, side: THREE.DoubleSide, emissive: 0x123a55, emissiveIntensity: 1 });
  lake = lakeMaterial();
  /** Handed over by the world before anything is drawn. */
  time: { value: number } = { value: 0 };
  powder: { value: THREE.Texture } = { value: plainSheet() };
  stone: THREE.Material | null = null;
  packed = packedMaterial(() => this.powder);
  dye = dyeMaterial(() => this.time);

  dispose() {
    for (const m of [this.solid, this.ice, this.glow, this.cave, this.lake, this.packed, this.dye]) m.dispose();
  }
}

/** Timber and steel: the grain shows in wood, and snow has settled on whatever is dull and faces up. Everything built with it stands in world space. */
function builtMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBuiltPos;\nvarying vec3 vBuiltN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBuiltPos = position;\nvBuiltN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBuiltPos;
        varying vec3 vBuiltN;
        float bHash(vec3 p){ return fract(sin(dot(p, vec3(41.3, 289.1, 97.7))) * 43758.5); }
        float bNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(bHash(i), bHash(i + vec3(1, 0, 0)), f.x), mix(bHash(i + vec3(0, 1, 0)), bHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(bHash(i + vec3(0, 0, 1)), bHash(i + vec3(1, 0, 1)), f.x), mix(bHash(i + vec3(0, 1, 1)), bHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 base = diffuseColor.rgb;
          float lum = dot(base, vec3(0.3, 0.59, 0.11));
          float wood = step(base.b * 1.6, base.r) * step(base.b, base.g) * step(base.g, base.r * 0.75) * (1.0 - smoothstep(0.2, 0.32, lum));
          float dull = max(wood, (1.0 - smoothstep(0.02, 0.09, max(base.r, base.b) - min(base.r, base.b))) * (1.0 - smoothstep(0.3, 0.45, lum)));
          float near_ = 1.0 - smoothstep(18.0, 90.0, vViewPosition.z);
          // Growth rings read as long thin streaks. Which way a beam runs does not matter much at this size.
          float streak = bNoise(vBuiltPos * vec3(26.0, 5.0, 26.0)) * 0.6 + bNoise(vBuiltPos * vec3(7.0, 1.6, 7.0)) * 0.4;
          diffuseColor.rgb *= mix(1.0, 0.45 + streak * 1.1, wood * (0.35 + 0.65 * near_));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * vec3(1.1, 1.0, 0.9), wood * 0.35);
          float lying = bNoise(vBuiltPos * 1.3) * 0.65 + bNoise(vBuiltPos * 5.0) * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 1.0), dull * smoothstep(0.6, 0.85, vBuiltN.y) * smoothstep(0.4, 0.55, lying));
        }`,
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.08, 0.10, 0.14);');
  };
  return mat;
}

/** Frozen lake: near mirror-smooth, with the sky caught in it at a glance and its depth showing straight down. */
function lakeMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.07, metalness: 0.18 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float lakeFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        // Looking straight down you see into the ice; at a glance it turns into a mirror of the sky.
        outgoingLight = outgoingLight * (0.72 + 0.28 * lakeFacing) + vec3(0.42, 0.6, 0.86) * pow(1.0 - lakeFacing, 3.0) * 0.85;
      }
      #include <opaque_fragment>`,
    );
  };
  return mat;
}

export interface Layers {
  solid: Build;
  ice: Build;
  glow: Build;
  lake: Build;
  /** Snow that has been pushed into shape. */
  packed: Build;
  dye: Dye;
  /** Models, already where they belong. */
  kit: THREE.BufferGeometry[];
  stones: THREE.BufferGeometry[];
}

export const layers = (): Layers => ({ solid: new Build(), ice: new Build(), glow: new Build(), lake: new Build(), packed: new Build(), dye: new Dye(), kit: [], stones: [] });

/** Stand a model up. False while the models have not arrived. */
export function stand(l: Layers, name: KitName, m: THREE.Matrix4): boolean {
  const art = raceArt();
  if (art) l.kit.push(art.kit.geo[name].clone().applyMatrix4(m));
  return !!art;
}

/** A cluster of icicles hanging `len` metres from (x, y, z): one long and thin, a few short ones frozen to it, none quite straight. */
function icicle(b: Build, x: number, y: number, z: number, len: number, n: number) {
  for (let k = 0; k < 4; k++) {
    const long = k ? len * (0.22 + rnd(n + k * 1.7) * 0.42) : len;
    const wide = (0.07 + long * 0.034) * (0.8 + rnd(n + k) * 0.5);
    const off = k ? (k - 2 || 0.6) * (0.2 + rnd(n + k * 3.1) * 0.16) : 0;
    b.add(new THREE.ConeGeometry(wide, long, 6, 1, true), k % 2 ? 0xe4f1fb : 0xc4dcee, at(x + off, y - long / 2 + 0.12, z + (rnd(n + k * 5.3) - 0.5) * 0.16, Math.PI + (rnd(n + k) - 0.5) * 0.08, rnd(n + k) * 3, (rnd(n + k * 2.3) - 0.5) * 0.1));
  }
}

/** A loose rock about `size` metres in radius, sunk a little into the snow. */
export function rock(l: Layers, x: number, y: number, z: number, size: number, n: number, tint: THREE.Color | number, tall = 1) {
  const art = raceArt();
  if (!art) {
    l.solid.add(new THREE.DodecahedronGeometry(size, 0), tint, at(x, y + size * 0.3, z, rnd(n) * 3, rnd(n + 1) * 3, 0, [1, tall, 1]), 1, true);
    return;
  }
  const g = art.stones[Math.floor(rnd(n + 2) * art.stones.length)]!.clone().applyMatrix4(at(x, y - size * 0.12, z, (rnd(n) - 0.5) * 0.3, rnd(n + 1) * 6.28, (rnd(n + 3) - 0.5) * 0.3, [size * 1.25, size * 1.35 * tall, size * 1.25]));
  const c = new THREE.Color(tint);
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b);
  l.stones.push(g);
}

export function assemble(l: Layers, mats: Materials): THREE.Group {
  const g = new THREE.Group();
  for (const k of ['solid', 'ice', 'glow', 'lake', 'packed', 'dye'] as const) {
    if (!l[k].triangles) continue;
    const mesh = new THREE.Mesh(l[k].geometry(), mats[k]);
    mesh.receiveShadow = k !== 'glow';
    mesh.castShadow = k === 'solid' || k === 'packed';
    g.add(mesh);
  }
  const art = raceArt();
  for (const [parts, mat] of [[l.kit, art?.kit.mat], [l.stones, mats.stone]] as const) {
    if (!parts.length || !mat) continue;
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    for (const p of parts) p.dispose();
  }
  return g;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const glowAt = (s: number) => zoneOf(zoneAt(s)).glow;

/** Everything built for one course slot, or null if the slot is empty or only holds logs. */
export function buildFeature(id: number, mats: Materials): THREE.Group | null {
  const l = layers();
  const ramp = getRamp(id);
  const crevasse = getCrevasse(id);
  const gates = gatesOf(id);
  if (ramp) addRamp(ramp, l);
  else if (crevasse) addBridge(crevasse, l);
  else if (gates.length) {
    for (const g of gates) addGate(g.x, g.s, l);
  } else return null;
  return assemble(l, mats);
}

/** Scenery for a section of the course, or null when the terrain says it all. */
export function buildSection(x: Section, mats: Materials): THREE.Group | null {
  const l = layers();
  if (x.type === 'leap') addLeap(x, l);
  else if (x.type === 'routes') addRoutes(x, l);
  else if (x.type === 'split') addRidge(x, l);
  else if (x.type === 'ice') addIce(x, l);
  else if (x.type === 'lake') addLake(x, l);
  else if (x.type === 'drop') {
    addWarning(x, l);
    addCliffEdge(x, l);
  } else if (x.type === 'canyon' || x.type === 'ravine') addWarning(x, l);
  else if (x.type === 'bends') addCorners(x, l);
  else if (x.type === 'secret') addSecret(x, l);
  else if (x.type === 'chasm') addBridge(chasmOf(x), l);
  else if (x.type === 'boss') addBoss(x, l);
  else return null;
  return assemble(l, mats);
}

/** Flags along the edge of the world, and painted hoops to fly through once you have left it. */
function addLeap(x: Section, l: Layers) {
  for (const r of ringsOf(x)) {
    const parts = 24;
    for (let k = 0; k < parts; k++) {
      const a = (k / parts) * Math.PI * 2;
      const tint = Math.floor(k / 6) % 2 ? 0x1f7fe0 : 0xf0442a;
      const g = new THREE.TorusGeometry(RING, 0.42, 7, 3, (Math.PI * 2) / parts);
      l.solid.add(g, tint, at(r.x, r.y, -r.s, 0, 0, a));
    }
    l.glow.add(new THREE.TorusGeometry(RING - 0.45, 0.07, 5, 48), 0xffe08a, at(r.x, r.y, -r.s), 1.8);
  }
  const s = x.s - 3;
  for (let i = -4; i <= 4; i++) {
    const px = trackCenter(s) + i * 3.6;
    const y = rimHeight(px, -s);
    l.solid.beam(v3(px, y - 0.4, -s), v3(px, y + 2.3, -s), 0.09, 0x22242c);
    l.ice.tri(v3(px, y + 2.3, -s), v3(px, y + 1.5, -s), v3(px + 1.3, y + 1.95, -s - 0.2), new THREE.Color(i % 2 ? 0x1f7fe0 : 0xf0442a));
  }
}

/** A timber bridge over the plunge, and the towers and ropes of the cable car on the far side. */
function addRoutes(x: Section, l: Layers) {
  const wood = [0x8a5a34, 0x7a4d2b, 0x9a6840];
  const tint = glowAt(x.s);
  const from = x.s + 1.2;
  const to = x.s + x.len - 0.05;
  const deck = (s: number, off: number, lift: number) => {
    const d = deckLine(Math.max(from, Math.min(to, s)))!;
    return v3(d.x + off, d.y + lift, -s);
  };
  // Planks, with a strip of packed snow down the middle to ride on.
  const snow = new THREE.Color(0xeaf3ff);
  for (let i = 0, s = from; s < to; i++, s += 1.5) {
    const a = deck(s, 0, -0.12);
    const b = deck(s + 1.5, 0, -0.12);
    const tilt = Math.atan2(b.y - a.y, 1.5);
    l.solid.add(new THREE.BoxGeometry(DECK_HALF * 2 + (rnd(i) - 0.5) * 0.4, 0.16, 1.44), wood[i % 3]!, at((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, tilt));
    const w = DECK_HALF - 0.75;
    const [p, q, r, t] = [deck(s, -w, 0.03), deck(s, w, 0.03), deck(s + 1.5, -w, 0.03), deck(s + 1.5, w, 0.03)];
    l.solid.tri(p, q, r, snow).tri(q, t, r, snow);
  }
  for (const side of [-1, 1]) {
    const edge = side * (DECK_HALF + 0.05);
    for (let s = from; s < to - 1; s += 6) {
      const n = Math.min(to, s + 6);
      l.solid.beam(deck(s, edge, 1.15), deck(n, edge, 1.15), 0.09, 0xd8c49a);
      l.solid.beam(deck(s, edge, 0.6), deck(n, edge, 0.6), 0.06, 0xd8c49a);
      l.solid.beam(deck(s, edge, -0.4), deck(s, edge, 1.25), 0.18, 0x5c3a20);
      l.solid.beam(deck(s, side * (DECK_HALF - 0.6), -0.4), deck(n, side * (DECK_HALF - 0.6), -0.4), 0.45, 0x4a2d19);
      // A lit edge, so the way ahead reads at any speed.
      l.glow.beam(deck(s, side * (DECK_HALF - 0.35), 0.06), deck(n, side * (DECK_HALF - 0.35), 0.06), 0.1, 0xffb347, 1.5);
    }
  }
  // Trestles down to the snow, braced crosswise.
  for (let s = from + 12; s < to; s += 15) {
    const feet = [-1, 1].map((side) => {
      const top = deck(s, side * (DECK_HALF - 0.5), -0.5);
      const fx = top.x + side * 1.1;
      return [top, v3(fx, rimHeight(fx, -s) - 1, -s)] as const;
    });
    for (const [a, b] of feet) l.solid.beam(a, b, 0.5, 0x5c3a20);
    const [[a0, a1], [b0, b1]] = feet as [readonly [THREE.Vector3, THREE.Vector3], readonly [THREE.Vector3, THREE.Vector3]];
    const tall = a0.y - a1.y;
    for (let k = 0; k < Math.floor(tall / 5); k++) {
      const u = (k * 5) / tall;
      const n = Math.min(1, ((k + 1) * 5) / tall);
      l.solid.beam(a0.clone().lerp(a1, u), b0.clone().lerp(b1, n), 0.2, 0x4a2d19);
      l.solid.beam(b0.clone().lerp(b1, u), a0.clone().lerp(a1, n), 0.2, 0x4a2d19);
    }
  }
  // The end of the bridge kicks up.
  l.glow.beam(deck(to, -DECK_HALF, 0.05), deck(to, DECK_HALF, 0.05), 0.3, 0xff5a1f, 2.4);

  // Chevrons on the snow: straight on over the edge.
  const mid = new THREE.Color(0xff3a2a).multiplyScalar(1.4);
  for (const d of [0, 4, 8]) {
    const s = x.s - 6 + d;
    const g = (off: number, ps: number) => {
      const px = trackCenter(ps) + off;
      return v3(px, rimHeight(px, -ps) + 0.07, -ps);
    };
    for (const side of [-1, 1]) {
      const [a, b, c, e] = [g(0, s + 2), g(0, s + 1), g(side * 2, s), g(side * 2, s - 1)];
      l.glow.tri(a, b, c, mid).tri(b, e, c, mid);
    }
  }

  // Cable car: ropes over every tower, and a lit frame where you jump on.
  const c = cableOf(x);
  const rope = (s: number) => {
    const r = roofAt(c, s);
    return v3(r.x, r.y + 2.95, -s);
  };
  for (let s = c.from; s < c.to; s += 7) l.solid.beam(rope(s), rope(Math.min(c.to, s + 7)), 0.1, 0x1c1f2a);
  for (const s of [c.from, c.from + 62, c.from + 122, c.from + 180, c.to]) {
    if (s > c.to) continue;
    const top = rope(s);
    const px = top.x + c.side * 2.6;
    l.solid.beam(v3(px, rimHeight(px, -s) - 2, -s), v3(px, top.y + 0.8, -s), 0.6, 0x8b95a5);
    l.solid.beam(v3(px + c.side * 0.4, top.y + 0.6, -s), v3(top.x - c.side * 0.8, top.y + 0.6, -s), 0.4, 0xc8202a);
    l.glow.add(new THREE.IcosahedronGeometry(0.28, 1), 0xff3b2a, at(px, top.y + 1.2, -s), 3);
  }
  for (const s of [c.from + 2, c.from + 10, c.from + 18]) {
    const r = roofAt(c, s);
    // Arrows in the air over the first few metres: up here.
    for (const side of [-1, 1]) for (const k of [0, 0.7]) l.glow.beam(v3(r.x + side * 1.1, r.y + 3.6 + k, -s), v3(r.x, r.y + 4.4 + k, -s), 0.2, tint, 1.8);
  }
}

/** Red and white arrow boards round the outside of every hairpin. */
function addCorners(x: Section, l: Layers) {
  for (let s = x.s + 6; s < x.s + x.len - 4; s += 5) {
    const bend = trackCenter(s + 10) - 2 * trackCenter(s) + trackCenter(s - 10);
    if (Math.abs(bend) < 2.6) continue;
    // The run curves toward `turn`, so the boards stand on the far side of it.
    const turn = Math.sign(bend);
    const px = trackCenter(s) - turn * (halfAt(s) + 1.2);
    const y = rimHeight(px, -s) + 0.5;
    const lean = Math.atan((trackCenter(s + 3) - trackCenter(s - 3)) / 6);
    if (stand(l, turn > 0 ? 'arrow_right' : 'arrow_left', at(px, y - 0.5, -s, 0, -lean * 0.7, 0))) continue;
    const m = at(px, y + 1, -s, 0, -lean * 0.7, 0);
    l.solid.add(new THREE.BoxGeometry(2.9, 1.5, 0.14), 0xe3273a, m);
    for (const side of [0.09, -0.09]) {
      for (const k of [-0.45, 0.45]) {
        for (const up of [1, -1]) {
          l.solid.add(new THREE.BoxGeometry(0.75, 0.24, 0.05), 0xffffff, m.clone().multiply(at(k, up * 0.23, side, 0, 0, -turn * up * 0.75)));
        }
      }
    }
    for (const k of [-1.1, 1.1]) l.solid.add(new THREE.BoxGeometry(0.12, 2, 0.12), 0x27304a, m.clone().multiply(at(k, -1, 0)));
  }
}

/** Broken rock capped with snow, down the middle of the run. */
function addRidge(x: Section, l: Layers) {
  const zone = zoneOf(zoneAt(x.s));
  const snow = new THREE.Color(zone.snow);
  const rock = new THREE.Color(zone.rock).multiplyScalar(0.95);
  const half = RIDGE_HALF + 0.6;
  const point = (s: number, off: number) => {
    const px = trackCenter(s) + off;
    const tall = ridgeShape(px, s);
    // Rough only near the top, where nobody rides.
    const jag = Math.abs(wobble(off * 0.9, 2.3, s * 0.31)) * Math.max(0, tall - 1.6) * 0.75;
    return v3(px, rimHeight(px, -s) + tall + jag + (tall > 0.05 ? 0.03 : -0.5), -s);
  };
  const cover = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) =>
    q.clone().sub(p).cross(r.clone().sub(p)).normalize().y > 0.66 ? snow : rock;
  for (let s = x.s; s < x.s + x.len; s += 2.5) {
    for (let k = 0; k < 8; k++) {
      const o0 = -half + (k * half) / 4;
      const o1 = o0 + half / 4;
      const [a, b, c, d] = [point(s, o0), point(s, o1), point(s + 2.5, o0), point(s + 2.5, o1)];
      l.solid.tri(a, b, c, cover(a, b, c)).tri(b, d, c, cover(b, d, c));
    }
  }
  // Two arrows on the nose of the ridge: go either way.
  const s = x.s + 5;
  const mid = trackCenter(s);
  const y = rimHeight(mid, -s) + 2.6;
  for (const side of [-1, 1]) {
    for (const k of [0, 1]) {
      const px = mid + side * (0.7 + k * 1.1);
      l.glow.beam(v3(px, y + 0.8, -s), v3(px + side * 0.8, y, -s), 0.2, glowAt(s), 1.6);
      l.glow.beam(v3(px, y - 0.8, -s), v3(px + side * 0.8, y, -s), 0.2, glowAt(s), 1.6);
    }
  }
  l.solid.beam(v3(mid, y - 3, -s - 0.2), v3(mid, y + 1.1, -s - 0.2), 0.16, 0x27304a);
}

/** Polished blue ice with pale cracks and a ragged shore. */
function addIce(x: Section, l: Layers) {
  const pale = new THREE.Color(0x9be9ff);
  const deep = new THREE.Color(0x0877c9);
  const point = (s: number, u: number) => {
    const taper = Math.min(1, (s - x.s) / 14, (x.s + x.len - s) / 14);
    const shore = ICE_HALF + wobble(s * 0.11, u, 1) * 1.2;
    const px = trackCenter(s) + u * shore * Math.sqrt(Math.max(0.02, taper));
    return v3(px, rimHeight(px, -s) + 0.07, -s);
  };
  const tint = (p: THREE.Vector3) => {
    const n = Math.abs(wobble(p.x * 0.23, 0.4, p.z * 0.17));
    return deep.clone().lerp(pale, n < 0.11 ? 1 : n * 0.3);
  };
  const rows = Math.ceil(x.len / 2.5);
  for (let i = 0; i < rows; i++) {
    const s0 = x.s + (x.len * i) / rows;
    const s1 = x.s + (x.len * (i + 1)) / rows;
    for (let j = 0; j < 14; j++) {
      const u0 = (j / 14) * 2 - 1;
      const u1 = ((j + 1) / 14) * 2 - 1;
      const [a, b, c, d] = [point(s0, u0), point(s0, u1), point(s1, u0), point(s1, u1)];
      l.ice.tri(a, b, c, tint(a), tint(b), tint(c)).tri(b, d, c, tint(b), tint(d), tint(c));
    }
    // A lit shoreline, so you can tell where your edges stop working.
    for (const side of [-1, 1]) {
      const a = point(s0, side);
      const b = point(s1, side);
      a.y += 0.06;
      b.y += 0.06;
      l.glow.beam(a, b, 0.2, 0x6fe6ff, 1.3);
    }
  }
}

/**
 * A frozen lake: clear blue-black ice over the deep middle, frosted and drifted toward the shore, crazed with cracks.
 * Reeds, rocks, fishing holes, a jetty and a couple of fishing huts round the edge. Nothing solid on the ice itself.
 */
function addLake(x: Section, l: Layers) {
  const end = x.s + x.len;
  const seed = x.s * 0.013;
  const deep = new THREE.Color(0x06466f);
  const mid = new THREE.Color(0x1f8cc0);
  const pale = new THREE.Color(0x9fdcf5);
  const frost = new THREE.Color(0xe2f4ff);
  // Shores wander a little, and never past the flat ground the terrain lays out for them.
  const shore = (s: number, side: number) => Math.max(0, lakeShore(s) - 0.6 + wobble(s * 0.07, side * 2.3 + seed, 1.7) * 1.1);
  const surface = (px: number, s: number, lift = 0.05) => v3(px, rimHeight(px, -s) + lift, -s);
  const point = (s: number, u: number) => surface(trackCenter(s) + u * shore(s, Math.sign(u) || 1), s);
  const c = new THREE.Color();
  const tint = (p: THREE.Vector3, u: number) => {
    const a = Math.abs(u);
    // Deep and dark down the middle, paler as it shallows toward the shore.
    c.copy(mid).lerp(deep, Math.max(0, 1 - a * 1.15) * 0.85).lerp(pale, THREE.MathUtils.smoothstep(a, 0.55, 0.95) * 0.85);
    // Patches of black ice so clear it looks like open water, and milky frost where the surface froze rough.
    const n = wobble(p.x * 0.05, 1.3, p.z * 0.05);
    if (n > 0.45) c.lerp(deep, Math.min(1, (n - 0.45) * 3) * 0.5);
    if (n < -0.4) c.lerp(frost, Math.min(1, (-n - 0.4) * 2.5) * 0.45);
    // Wind-blown streaks of powder, combed the same way across the whole lake.
    const streak = Math.sin(p.x * 0.31 + p.z * 0.11 + wobble(p.x * 0.04, 0, p.z * 0.04) * 3);
    if (streak > 0.86) c.lerp(frost, (streak - 0.86) * 4);
    return c.clone();
  };
  const rows = Math.ceil(x.len / 2.5);
  const cols = 24;
  for (let i = 0; i < rows; i++) {
    const s0 = x.s + (x.len * i) / rows;
    const s1 = x.s + (x.len * (i + 1)) / rows;
    for (let j = 0; j < cols; j++) {
      const u0 = (j / cols) * 2 - 1;
      const u1 = ((j + 1) / cols) * 2 - 1;
      const [a, b, d, e] = [point(s0, u0), point(s0, u1), point(s1, u0), point(s1, u1)];
      const [ta, tb, td, te] = [tint(a, u0), tint(b, u1), tint(d, u0), tint(e, u1)];
      l.lake.tri(a, b, d, ta, tb, td).tri(b, e, d, tb, te, td);
    }
  }

  // Cracks: thin pale lines that wander out from a few points and fork.
  const crack = new THREE.Color(0xe8f8ff);
  const inside = (px: number, s: number) => s > x.s + 4 && s < end - 4 && Math.abs(px - trackCenter(s)) < shore(s, Math.sign(px - trackCenter(s)) || 1) - 0.8;
  const walk = (px: number, s: number, heading: number, steps: number, width: number, n: number) => {
    for (let k = 0; k < steps; k++) {
      const step = 1.4 + rnd(n + k * 1.7) * 1.8;
      heading += (rnd(n + k * 3.1) - 0.5) * 0.9;
      const nx = px + Math.sin(heading) * step;
      const ns = s + Math.cos(heading) * step;
      if (!inside(nx, ns)) return;
      const side = v3(Math.cos(heading), 0, Math.sin(heading)).multiplyScalar(width / 2);
      const a = surface(px, s, 0.075);
      const b = surface(nx, ns, 0.075);
      l.ice.tri(a.clone().sub(side), a.clone().add(side), b.clone().add(side), crack).tri(a.clone().sub(side), b.clone().add(side), b.clone().sub(side), crack);
      if (rnd(n + k * 5.3) < 0.28 && steps > 4) walk(nx, ns, heading + (rnd(n + k) < 0.5 ? -1 : 1) * (0.6 + rnd(n + k * 9) * 0.6), Math.floor(steps / 2), width * 0.7, n + k * 13 + 7);
      px = nx;
      s = ns;
      width *= 0.94;
    }
  };
  const origins = Math.round(x.len / 9);
  for (let i = 0; i < origins; i++) {
    const n = x.s + i * 17.3;
    const s = x.s + 10 + rnd(n) * (x.len - 20);
    const px = trackCenter(s) + (rnd(n + 1) - 0.5) * 1.6 * lakeShore(s);
    if (!inside(px, s)) continue;
    for (let k = 0; k < 3; k++) walk(px, s, rnd(n + k * 2.2) * Math.PI * 2, 6 + Math.floor(rnd(n + k) * 8), 0.16, n * 3 + k * 31);
  }

  // Fishing holes near the shore, well off the line: a dark eye of water, a ring of slush and a little flag.
  const water = new THREE.Color(0x041c2e);
  const slush = new THREE.Color(0xd5ecf8);
  for (let i = 0; i < 7; i++) {
    const n = x.s * 1.7 + i * 9.1;
    const s = x.s + 14 + rnd(n) * (x.len - 28);
    const side = rnd(n + 2) < 0.5 ? -1 : 1;
    const px = trackCenter(s) + side * shore(s, side) * (0.7 + rnd(n + 3) * 0.16);
    if (Math.abs(px - lineX(s)) < 9) continue;
    const p = surface(px, s, 0.07);
    l.lake.add(new THREE.CircleGeometry(0.55, 14), water, at(p.x, p.y + 0.005, p.z, -Math.PI / 2, 0, 0));
    l.solid.add(new THREE.RingGeometry(0.55, 1.0, 14), slush, at(p.x, p.y, p.z, -Math.PI / 2, 0, 0));
    l.solid.beam(v3(p.x + 0.8, p.y, p.z), v3(p.x + 0.8, p.y + 0.9, p.z), 0.04, 0x3a2416);
    l.ice.tri(v3(p.x + 0.8, p.y + 0.9, p.z), v3(p.x + 0.8, p.y + 0.6, p.z), v3(p.x + 1.25, p.y + 0.78, p.z), new THREE.Color(0xff5a1f));
  }

  // Blue and white marker poles round the shore, so the edge of the ice reads at speed.
  for (const side of [-1, 1]) {
    for (let s = x.s + 10; s < end - 8; s += 11) {
      if (lakeShore(s) < 6) continue;
      const px = trackCenter(s) + side * (lakeShore(s) + 1.3);
      const y = rimHeight(px, -s);
      stand(l, 'marker_pole', at(px, y - 0.05, -s, 0, s));
    }
  }

  // Frozen reeds and snow-capped rocks along both shores.
  const reed = new THREE.Color(0xb48c4c);
  const reedDark = new THREE.Color(0x7d5e32);
  for (const side of [-1, 1]) {
    for (let s = x.s + 6; s < end - 6; s += 5) {
      const n = s * 3.3 + side * 7;
      if (rnd(n) < 0.35 || lakeShore(s) < 4) continue;
      const base = trackCenter(s) + side * (shore(s, side) + 0.5 + rnd(n + 1) * 1.6);
      const y = rimHeight(base, -s);
      const blades = 5 + Math.floor(rnd(n + 2) * 6);
      for (let k = 0; k < blades; k++) {
        const tall = 0.7 + rnd(n + k) * 0.9;
        const lean = (rnd(n + k * 2) - 0.5) * 0.5;
        const ox = (rnd(n + k * 3) - 0.5) * 0.7;
        const oz = (rnd(n + k * 4) - 0.5) * 0.7;
        l.solid.add(new THREE.ConeGeometry(0.035, tall, 3, 1, true), k % 3 ? reed : reedDark, at(base + ox, y + tall / 2 - 0.05, -s + oz, lean, 0, lean * 0.6));
      }
    }
    for (let k = 0; k < 4; k++) {
      const n = x.s * 0.7 + side * 31 + k * 5.7;
      const s = x.s + 12 + rnd(n) * (x.len - 24);
      const px = trackCenter(s) + side * (shore(s, side) + 3 + rnd(n + 1) * 3);
      const y = rimHeight(px, -s);
      const r = 0.6 + rnd(n + 2) * 0.9;
      rock(l, px, y, -s, r, n + 3, zoneOf(zoneAt(s)).rock, 0.8);
    }
  }

  // A timber jetty running out from one shore, and two fishing huts up on the bank.
  const dockSide = rnd(seed * 31) < 0.5 ? -1 : 1;
  const ds = x.s + x.len * (0.35 + rnd(seed * 7) * 0.3);
  const root = trackCenter(ds) + dockSide * (lakeShore(ds) + 1.5);
  const tip = trackCenter(ds) + dockSide * (lakeShore(ds) - 6.5);
  const dy = rimHeight(root, -ds) + 0.45;
  const wood = [0x8a5a34, 0x7a4d2b, 0x9a6840];
  for (let k = 0; k <= 10; k++) {
    const px = root + (tip - root) * (k / 10);
    l.solid.add(new THREE.BoxGeometry(0.75, 0.12, 2.4), wood[k % 3]!, at(px, dy, -ds));
  }
  for (const k of [0, 0.5, 1]) {
    const px = root + (tip - root) * k;
    for (const o of [-1.05, 1.05]) l.solid.beam(v3(px, rimHeight(px, -ds) - 0.3, -ds + o), v3(px, dy + 0.9, -ds + o), 0.16, 0x4a2d19);
  }
  l.solid.add(new THREE.BoxGeometry(Math.abs(tip - root) + 0.6, 0.05, 2.2), 0xf4f8ff, at((root + tip) / 2, dy + 0.085, -ds));

  const huts = [0xc8312b, 0x1f8a8a];
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? -dockSide : dockSide;
    const s = x.s + x.len * (k === 0 ? 0.3 : 0.75);
    const px = trackCenter(s) + side * (lakeShore(s) + 5.5);
    const y = rimHeight(px, -s);
    const m = at(px, y, -s, 0, -side * (Math.PI / 2), 0);
    if (stand(l, 'ice_hut', m)) {
      l.glow.add(new THREE.PlaneGeometry(0.46, 0.46), 0xffb75a, m.clone().multiply(at(0.68, 1.42, 1.42)), 1.3);
      continue;
    }
    const part = (geo: THREE.BufferGeometry, tint: number, lx: number, ly: number, lz: number, rx = 0) => l.solid.add(geo, tint, m.clone().multiply(at(lx, ly, lz, rx)));
    part(new THREE.BoxGeometry(2.2, 3.2, 2.6), huts[k]!, 0, 0.4, 0);
    for (const sd of [-1, 1]) {
      part(new THREE.BoxGeometry(2.6, 0.12, 1.7), 0x3a2416, 0, 2.3, sd * 0.7, sd * 0.5);
      part(new THREE.BoxGeometry(2.7, 0.18, 1.7), 0xf7fbff, 0, 2.42, sd * 0.72, sd * 0.5);
    }
    part(new THREE.CylinderGeometry(0.09, 0.09, 1.4, 6), 0x2a2c33, 0.6, 3.0, -0.4);
    part(new THREE.BoxGeometry(0.8, 1.5, 0.08), 0x4a2d19, 0, 0.75, 1.32);
    l.glow.add(new THREE.BoxGeometry(0.6, 0.5, 0.06), 0xffb13d, m.clone().multiply(at(-0.7, 1.4, 1.32)), 2.2);
  }

  // Yellow thin-ice boards either side at the way in: a cracked sheet on a diamond.
  const s = x.s + 4;
  for (const side of [-1, 1]) {
    const px = trackCenter(s) + side * (halfAt(s) + 1.4);
    const y = rimHeight(px, -s);
    l.solid.beam(v3(px, y - 0.4, -s), v3(px, y + 2.4, -s), 0.1, 0x27304a);
    const m = at(px, y + 2.4, -s, 0, 0, Math.PI / 4);
    l.solid.add(new THREE.BoxGeometry(1.05, 1.05, 0.06), 0x14161e, m);
    l.solid.add(new THREE.BoxGeometry(0.9, 0.9, 0.08), 0xffc21f, m);
    const zig = [v3(-0.5, -0.05, 0), v3(-0.15, 0.08, 0), v3(0.05, -0.12, 0), v3(0.5, 0.06, 0)];
    for (let k = 0; k < zig.length - 1; k++) {
      const a = zig[k]!.clone().applyMatrix4(at(px, y + 2.4, -s + 0.06));
      const b = zig[k + 1]!.clone().applyMatrix4(at(px, y + 2.4, -s + 0.06));
      l.solid.beam(a, b, 0.07, 0x1f6fe0);
    }
  }
}

/** Lit chevrons on posts either side, just before the run changes. Down for a drop, inward for a canyon. */
function addWarning(x: Section, l: Layers) {
  const s = x.s - 8;
  const tint = glowAt(s);
  for (const side of [-1, 1]) {
    const px = trackCenter(s) + side * (halfAt(s) - 1.2);
    const y = rimHeight(px, -s);
    l.solid.beam(v3(px, y - 0.5, -s), v3(px, y + 3.6, -s), 0.16, 0x27304a);
    for (const k of [0, 1, 2]) {
      if (x.type === 'drop') {
        const top = y + 3.3 - k * 0.75;
        l.glow.beam(v3(px - 0.7, top, -s), v3(px, top - 0.6, -s), 0.17, tint, 1.6);
        l.glow.beam(v3(px + 0.7, top, -s), v3(px, top - 0.6, -s), 0.17, tint, 1.6);
      } else {
        const ix = px - side * k * 0.7;
        l.glow.beam(v3(ix, y + 3.4, -s), v3(ix - side * 0.6, y + 2.8, -s), 0.17, tint, 1.6);
        l.glow.beam(v3(ix, y + 2.2, -s), v3(ix - side * 0.6, y + 2.8, -s), 0.17, tint, 1.6);
      }
    }
  }
}

/**
 * A cliff reads from far off: a second set of chevrons well before it, orange poles with flags down both edges of the
 * run as it crests, and a glowing line across the lip itself, so you know exactly where the snow ends.
 */
function addCliffEdge(x: Section, l: Layers) {
  const tint = glowAt(x.s);
  const early = x.s - 70;
  for (const side of [-1, 1]) {
    const px = trackCenter(early) + side * (halfAt(early) - 1.2);
    const y = rimHeight(px, -early);
    l.solid.beam(v3(px, y - 0.5, -early), v3(px, y + 3.6, -early), 0.16, 0x27304a);
    for (const k of [0, 1]) {
      const top = y + 3.3 - k * 0.75;
      l.glow.beam(v3(px - 0.7, top, -early), v3(px, top - 0.6, -early), 0.17, tint, 1.6);
      l.glow.beam(v3(px + 0.7, top, -early), v3(px, top - 0.6, -early), 0.17, tint, 1.6);
    }
  }
  // Flag poles down both edges over the crest, closer together toward the lip.
  for (let d = 34; d >= 1; d -= d > 12 ? 6 : 3) {
    const s = x.s - d;
    for (const side of [-1, 1]) {
      const px = trackCenter(s) + side * (halfAt(s) + 0.6);
      const y = rimHeight(px, -s);
      l.solid.beam(v3(px, y - 0.3, -s), v3(px, y + 2.1, -s), 0.05, 0xff6a1a);
      l.solid.add(new THREE.BoxGeometry(0.03, 0.42, 0.62), (d / 3) % 2 < 1 ? 0xff6a1a : 0x1d2236, at(px, y + 1.86, -s - 0.33));
    }
  }
  // The lip line, laid on the snow right across the run.
  const s = x.s - 0.6;
  const half = halfAt(s);
  const mid = trackCenter(s);
  for (let k = -half; k < half; k += 2) {
    const a = mid + k;
    const b = mid + Math.min(half, k + 2);
    l.glow.beam(v3(a, rimHeight(a, -s) + 0.07, -s), v3(b, rimHeight(b, -s) + 0.07, -s), 0.09, tint, 1.4);
  }
}

/** A kicker shaped out of snow: groomed up to the lip, cut clean underneath, its line sprayed on in dye. */
export function addRamp(r: Ramp, l: Layers) {
  const accent = r.big ? 0xffb81f : 0xff5a1f;
  const top = (x: number, s: number, lift: number) => v3(x, rimHeight(x, -s) + rampHeight(x, -s) + lift, -s);

  /** A strip of the ramp surface between two x offsets and two positions along it. */
  const patch = (x0: number, x1: number, u0: number, u1: number, lift: number, rows: number, cols: number, skew = 0) => {
    const verts: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const x = r.x + x0 + ((x1 - x0) * j) / cols;
        const u = Math.min(0.999, u0 + ((u1 - u0) * i) / rows - skew * Math.abs(x - r.x));
        const p = top(x, r.lip - r.len + u * r.len, lift);
        verts.push(p.x, p.y, p.z);
        if (i < rows && j < cols) {
          const a = i * (cols + 1) + j;
          const c = a + cols + 1;
          idx.push(a, a + 1, c, a + 1, c + 1, c);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  const pale = new THREE.Color(0xf3f7fd);
  const cold = new THREE.Color(0xcfe0f4);
  const c = new THREE.Color();
  const from = r.lip - r.len;
  l.packed.add(patch(-6, 6, 0, 0.999, 0.03, 18, 24), (p) => c.copy(pale).lerp(cold, THREE.MathUtils.clamp((-p.z - from) / r.len, 0, 1) * 0.45 + wobble(p.x, 0, p.z) * 0.06));
  // Dye, the way racecourses mark a jump: a line up each side, arrows up the middle and a band along the lip.
  const on = (dx: number, u: number, lift = 0.07) => top(r.x + dx, from + Math.min(0.998, u) * r.len, lift);
  for (const side of [-1, 1]) l.dye.ribbon((u, v) => on(side * 4.4 + u * 0.17, 0.05 + v * 0.94), { long: r.len * 0.94, wide: 0.17, color: 0x0f3fd0, glow: 0.35, cols: 1 });
  l.dye.ribbon((u, v) => on(u * 1.9, 0.22 + v * 0.68, 0.08), { long: r.len * 0.68, wide: 1.9, color: accent, arrows: true, glow: 0.9, cols: 6 });
  // Laid across, so its length runs from one side to the other.
  l.dye.ribbon((u, v) => on((v * 2 - 1) * 4.6, 0.972 + u * 0.022, 0.09), { long: 9.2, wide: 0.022 * r.len, color: accent, glow: 1.5, rows: 12, cols: 1 });

  // Under the lip, the face the shovels left, and the name across it for whoever looks back.
  const s = r.lip - 0.02;
  const shade = new THREE.Color(0xc3d6ee);
  for (let j = 0; j < 24; j++) {
    const a = top(r.x - 6 + j / 2, s, 0.03);
    const b = top(r.x - 5.5 + j / 2, s, 0.03);
    const low = (p: THREE.Vector3) => v3(p.x, rimHeight(p.x, p.z) - 0.6, p.z - 0.25);
    const [a0, b0] = [low(a), low(b)];
    l.packed.tri(a, a0, b, pale, shade, pale).tri(a0, b0, b, shade, shade, pale);
  }

  // Flags either side, tall enough to find from far up the run.
  for (const side of [-1, 1]) {
    const x = r.x + side * 6.9;
    const size = (r.height + (r.big ? 6.4 : 4)) / 5.7;
    if (!stand(l, side < 0 ? 'flag_red' : 'flag_navy', at(x, rimHeight(x, -s) - 0.1, -s, 0, 0, 0, size))) l.solid.beam(v3(x, rimHeight(x, -s), -s), v3(x, rimHeight(x, -s) + size * 5, -s), 0.12, 0x22242c);
  }
  if (r.big) {
    // The big ones wear the name, on a cloth between two masts.
    const y = rimHeight(r.x, -s) + r.height + 5.6;
    for (const side of [-1, 1]) {
      const x = r.x + side * 7.6;
      l.solid.beam(v3(x, rimHeight(x, -s) - 0.6, -s - 0.4), v3(x, y + 1.9, -s - 0.4), 0.2, 0x8b95a5);
    }
    for (const e of [0, 1.7]) l.solid.beam(v3(r.x - 7.6, y + e, -s - 0.4), v3(r.x + 7.6, y + e, -s - 0.4), 0.09, 0x8b95a5);
    const art = raceArt();
    if (art) l.kit.push(art.kit.geo.name_cloth.clone().applyMatrix4(at(r.x, y + 0.85, -s - 0.4)));
  }
}

/** The boss jump: a kicker of blue ice right across the run, its lip lit up, and tall flags marking the edge of the drop. */
function addBoss(b: Section, l: Layers) {
  const from = b.s - BOSS_KICK_LEN;
  const rows = 20;
  const cols = 32;
  const verts: number[] = [];
  const idx: number[] = [];
  const pale = new THREE.Color(0xf3f7fd);
  const deep = new THREE.Color(0xc4d9f2);
  const c = new THREE.Color();
  for (let i = 0; i <= rows; i++) {
    const s = from + (BOSS_KICK_LEN * i) / rows - (i === rows ? 0.02 : 0);
    const half = halfAt(s) + 1.5;
    for (let j = 0; j <= cols; j++) {
      const x = trackCenter(s) - half + (2 * half * j) / cols;
      verts.push(x, rimHeight(x, -s) + rampHeight(x, -s) + 0.04, -s);
      if (i < rows && j < cols) {
        const a = i * (cols + 1) + j;
        idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  l.packed.add(geo, (p) => c.copy(pale).lerp(deep, THREE.MathUtils.clamp((-p.z - from) / BOSS_KICK_LEN, 0, 1) * 0.5 + wobble(p.x, 0, p.z) * 0.06));
  // The lip in dye from bank to bank, and the cut face under it.
  const s = b.s - 0.05;
  const half = halfAt(s) + 1.5;
  const mid = trackCenter(s);
  const on = (x: number, ps: number, lift: number) => v3(x, rimHeight(x, -ps) + rampHeight(x, -ps) + lift, -ps);
  l.dye.ribbon((u, v) => on(mid + (v * 2 - 1) * half, s - 0.7 + u * 0.68, 0.09), { long: half * 2, wide: 0.68, color: 0xff5a1f, glow: 1.6, rows: 24, cols: 1 });
  for (let k = 0; k < 24; k++) {
    const x0 = mid - half + (2 * half * k) / 24;
    const x1 = mid - half + (2 * half * (k + 1)) / 24;
    const [p, q] = [on(x0, s, 0.06), on(x1, s, 0.06)];
    const low = (e: THREE.Vector3) => v3(e.x, rimHeight(e.x, e.z) - 0.6, e.z - 0.3);
    l.packed.tri(p, low(p), q, pale, deep, pale).tri(low(p), low(q), q, deep, deep, pale);
  }
  // Three lanes of arrows up the kicker.
  for (const lane of [-1, 0, 1]) {
    l.dye.ribbon((u, v) => {
      const ps = from + (0.2 + v * 0.68) * BOSS_KICK_LEN;
      return on(trackCenter(ps) + lane * half * 0.52 + u * 2.4, ps, 0.1);
    }, { long: BOSS_KICK_LEN * 0.68, wide: 2.4, color: 0xffb81f, arrows: true, glow: 1.1, cols: 6 });
  }
  // Flags three men high either side of the lip, with beacons over them, seen from far up the hill.
  for (const side of [-1, 1]) {
    const x = mid + side * (half + 1.4);
    const base = rimHeight(x, -s);
    stand(l, side < 0 ? 'flag_red' : 'flag_navy', at(x, base - 0.2, -s, 0, 0, 0, 2.3));
    stand(l, 'flag_white', at(x + side * 3.4, rimHeight(x + side * 3.4, -s + 4) - 0.2, -s + 4, 0, 0, 0, 1.9));
    l.glow.add(new THREE.IcosahedronGeometry(0.22, 1), 0xffb81f, at(x + 0.9, base + 13.4, -s), 3.5);
  }
}

function addBridge(c: Crevasse, l: Layers) {
  const wood = [0x8a5a34, 0x7a4d2b, 0x9a6840];
  const span = c.end - c.start;
  const half = bridgeHalf(c);
  const bx = (s: number) => bridgeX(c, s);
  const x = c.bridgeX;
  const place = (px: number, s: number, lift: number) => v3(px, rimHeight(px, -s) + lift, -s);
  const count = Math.floor(span / 0.6) + 3;
  for (let i = 0; i < count; i++) {
    const s = c.start - 0.6 + i * 0.6;
    const x = bx(s);
    if (s > c.start && s < c.end && !onBridge(x, s, c)) continue;
    const along = Math.atan2(rimHeight(x, -(s + 0.5)) - rimHeight(x, -(s - 0.5)), 1);
    const tilt = Math.atan2(rimHeight(x + 1, -s) - rimHeight(x - 1, -s), 2);
    const p = place(x, s, -0.05);
    const ragged = (rnd(i + c.id) - 0.5) * 0.35;
    l.solid.add(new THREE.BoxGeometry(half * 2 + ragged, 0.12, 0.52), wood[i % 3]!, at(p.x + ragged * 0.3, p.y, p.z, along, (rnd(i * 3) - 0.5) * 0.05, tilt));
  }
  // Posts and two rope rails. A broken bridge leaves its ropes hanging into the gap.
  for (const side of [-1, 1]) {
    const posts = Math.max(8, Math.round(span / 3.2));
    let last: THREE.Vector3 | null = null;
    for (let i = 0; i <= posts; i++) {
      const s = c.start - 0.4 + (i * (span + 0.8)) / posts;
      const px = bx(s) + side * (half + 0.12);
      if (s > c.start && s < c.end && !onBridge(bx(s), s, c)) {
        if (last) l.solid.beam(last, v3(px, last.y - 5, last.z - 0.8), 0.06, 0xd8c49a);
        last = null;
        continue;
      }
      const foot = place(px, s, -0.3);
      const head = place(px, s, 1.15);
      l.solid.beam(foot, head, 0.14, 0x5c3a20);
      if (last) l.solid.beam(last, head, 0.06, 0xd8c49a);
      last = head;
    }
    // Main beams under the deck.
    for (const [u0, u1] of c.broken ? ([[0, 0.3], [0.7, 1]] as const) : ([[0, 1]] as const)) {
      // In lengths, so a long bridge can follow the run.
      const pieces = Math.max(1, Math.round(((u1 - u0) * span) / 8));
      for (let k = 0; k < pieces; k++) {
        const a = c.start + (u0 + ((u1 - u0) * k) / pieces) * span - (k === 0 ? 0.5 : 0);
        const b = c.start + (u0 + ((u1 - u0) * (k + 1)) / pieces) * span + (k === pieces - 1 ? 0.5 : 0);
        l.solid.beam(place(bx(a) + side * 1.7, a, -0.3), place(bx(b) + side * 1.7, b, -0.3), 0.3, 0x4a2d19);
      }
    }
    // Lamps on the bridge mouth show where it is from far up the run.
    const lamp = place(bx(c.start) + side * (half + 0.47), c.start - 1.6, 0);
    l.solid.beam(lamp, v3(lamp.x, lamp.y + 4.4, lamp.z), 0.16, 0x3a2416);
    l.glow.add(new THREE.IcosahedronGeometry(0.34, 1), 0xffb347, at(lamp.x, lamp.y + 4.5, lamp.z), 3.5);
  }
  // Warning flags along the lip, and icicles of blue ice hanging from the far wall.
  const mid = trackCenter(c.start);
  for (let i = -5; i <= 5; i++) {
    const fx = mid + i * 3.1;
    if (Math.abs(fx - x) < half + 1.2) continue;
    const f = place(fx, c.start - 2.2, 0);
    l.solid.beam(f, v3(f.x, f.y + 1.5, f.z), 0.07, 0x22242c);
    l.ice.tri(v3(f.x, f.y + 1.5, f.z), v3(f.x, f.y + 0.85, f.z), v3(f.x + 0.9, f.y + 1.2, f.z + 0.1), new THREE.Color(0xff2a2a));
  }
  for (let i = 0; i < 34; i++) {
    const far = i % 2 === 0;
    const ix = (far ? trackCenter(c.end) : mid) + (i / 33 - 0.5) * (c.chasm ? 64 : 44);
    const len = 2 + rnd(i * 7 + c.id) * 6;
    const p = place(ix, far ? c.end - 0.3 : c.start + 0.3, 0);
    icicle(l.ice, p.x, p.y - 0.1, p.z + (far ? -0.1 : 0.1), len, i * 7 + c.id);
  }
}

function addGate(x: number, s: number, l: Layers) {
  const y = rimHeight(x, -s);
  const glow = glowAt(s);
  const tilt = Math.atan2(rimHeight(x + 2, -s) - rimHeight(x - 2, -s), 4);
  const m = at(x, y + 1.1, -s, 0, 0, tilt);
  l.glow.add(new THREE.TorusGeometry(GATE_HALF + 0.1, 0.13, 8, 30, Math.PI), glow, m, 2.6);
  l.solid.add(new THREE.TorusGeometry(GATE_HALF + 0.42, 0.2, 6, 24, Math.PI), 0x20283c, m.clone());
  for (const side of [-1, 1]) {
    const px = x + side * (GATE_HALF + 0.1);
    const foot = rimHeight(px, -s) - 0.3;
    const head = y + 1.1 + Math.sin(tilt) * side * GATE_HALF;
    l.glow.beam(v3(px, foot, -s), v3(px, head, -s), 0.26, glow, 2.6);
    l.solid.beam(v3(px + side * 0.32, foot, -s), v3(px + side * 0.32, head + 0.1, -s), 0.4, 0x20283c);
  }
  // Arrows painted on the snow, leading in.
  const c = new THREE.Color(glow).multiplyScalar(1.5);
  for (const d of [4, 7, 10]) {
    for (const side of [-1, 1]) {
      const g = (px: number, ps: number) => v3(px, rimHeight(px, -ps) + 0.06, -ps);
      const tip = g(x, s - d + 1.3);
      const back = g(x, s - d + 0.7);
      const out = g(x + side * 1.5, s - d);
      const outBack = g(x + side * 1.5, s - d - 0.6);
      l.glow.tri(tip, back, out, c).tri(back, outBack, out, c);
    }
  }
}

/** Profile of the ice cave: angle 0 is the right wall, PI the left. Offset from the run centre. */
function arch(angle: number, grow: number): [number, number] {
  const a = TUNNEL_HALF + 2.5 + grow;
  const b = TUNNEL_ROOF + 4 + grow;
  return [Math.cos(angle) * a, Math.pow(Math.max(0, Math.sin(angle)), 0.75) * b];
}

/** The mountain you ski through: two rocky faces with a hole, joined by a glowing ice cave. */
export function buildTunnel(t: Tunnel, part: 'entrance' | 'cave' | 'exit', mats: Materials, phone: boolean): THREE.Group {
  const from = zoneOf(t.act);
  const to = zoneOf(t.act + 1);
  const l = layers();
  const floor = (s: number) => rimHeight(trackCenter(s), -s);

  // Faces. Each wraps from the rim of the hole up and back over the tunnel, so it reads as a mountain.
  const around = 40;
  const out = 11;
  for (const [name, s0, dir, zone] of [['entrance', t.start, 1, from], ['exit', t.end, -1, to]] as const) {
    if (name !== part) continue;
    const cx = trackCenter(s0);
    const cy = floor(s0);
    const point = (i: number, k: number) => {
      const a = -0.08 + (i / around) * (Math.PI + 0.16);
      const u = k / out;
      const [hx, hy] = arch(a, 0);
      const spread = Math.pow(u, 1.15);
      const rough = k === 0 ? 0.6 : 5 + u * 13;
      const nx = wobble(a * 5, u * 6, s0 * 0.01);
      const ny = wobble(a * 4 + 9, u * 7, s0 * 0.01);
      const lift = 0.3 + 0.7 * Math.max(0, Math.sin(a));
      return v3(
        cx + hx + Math.cos(a) * spread * 80 + nx * rough,
        cy + (a < 0 || a > Math.PI ? -4 : hy) + spread * 118 * lift + Math.abs(ny) * rough,
        -(s0 + dir * (spread * 92 - (k === 1 ? 4 : 0) + nx * rough * 0.35)),
      );
    };
    const snow = new THREE.Color(zone.snow);
    const rock = new THREE.Color(zone.rock).multiplyScalar(1.1);
    const dark = new THREE.Color(zone.rock).multiplyScalar(0.6);
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    const face = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
      n.subVectors(q, p).cross(r.clone().sub(p)).normalize();
      const up = Math.abs(n.y);
      c.copy(up > 0.66 ? snow : dark);
      if (up <= 0.66) c.lerp(rock, 0.5 + 0.5 * Math.sin(p.y * 0.5 + p.x * 0.1));
      l.solid.tri(p, q, r, c.clone());
    };
    for (let i = 0; i < around; i++) {
      for (let k = 0; k < out; k++) {
        const a = point(i, k);
        const b = point(i + 1, k);
        const a1 = point(i, k + 1);
        const b1 = point(i + 1, k + 1);
        if (dir > 0) {
          face(a, a1, b);
          face(b, a1, b1);
        } else {
          face(a, b, a1);
          face(b, b1, a1);
        }
      }
      // A glowing rim makes the mouth readable from the far side of the valley.
      const [x0, y0] = arch((i / around) * Math.PI, -0.4);
      const [x1, y1] = arch(((i + 1) / around) * Math.PI, -0.4);
      l.glow.beam(v3(cx + x0, cy + y0, -(s0 - dir * 0.8)), v3(cx + x1, cy + y1, -(s0 - dir * 0.8)), 0.3, dir > 0 ? to.glow : zone.glow, 2.4);
    }
  }

  if (part !== 'cave') {
    const face = assemble(l, mats);
    // Far too big for the shadow box.
    face.children.forEach((o) => (o.castShadow = false));
    return face;
  }

  // The cave itself.
  const cave = new Build();
  const rings = phone ? 32 : 52;
  const sides = phone ? 18 : 28;
  const pale = new THREE.Color(0xcdf1ff);
  const deep = new THREE.Color(0x2a72b8);
  const tintGlow = new THREE.Color(to.glow);
  const ringPoint = (i: number, j: number) => {
    const s = t.start + ((t.end - t.start) * i) / rings;
    const a = (j / sides) * Math.PI;
    const rib = i % 4 === 0 ? -1.3 : 0;
    const bump = i === 0 || i === rings ? 0 : wobble(i * 0.9, j * 0.8, t.act) * 1.1;
    const [x, y] = arch(a, rib + bump);
    const low = j === 0 || j === sides ? -5 : 0;
    return v3(trackCenter(s) + x, floor(s) + y + low, -s);
  };
  const colour = (i: number, j: number) => {
    const c = deep.clone().lerp(pale, THREE.MathUtils.clamp(0.35 + wobble(i * 1.7, j * 1.3, 3) * 0.5 + (i % 4 === 0 ? 0.35 : 0), 0, 1));
    return c.lerp(tintGlow, 0.22 + 0.16 * Math.sin(i * 0.6 + j * 0.4));
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = ringPoint(i, j);
      const b = ringPoint(i, j + 1);
      const a1 = ringPoint(i + 1, j);
      const b1 = ringPoint(i + 1, j + 1);
      cave.tri(a, b, a1, colour(i, j), colour(i, j + 1), colour(i + 1, j));
      cave.tri(b, b1, a1, colour(i, j + 1), colour(i + 1, j + 1), colour(i + 1, j));
    }
  }
  const icicles = phone ? 45 : 110;
  for (let i = 0; i < icicles; i++) {
    const s = t.start + 4 + rnd(i + t.act * 50) * (t.end - t.start - 8);
    const [x, y] = arch(0.5 + rnd(i * 3.3) * (Math.PI - 1), -0.2);
    const len = 1 + rnd(i * 5.1) * 3.4;
    cave.add(new THREE.ConeGeometry(0.22 + len * 0.07, len, 5, 1, true), i % 3 ? 0xa9e4ff : 0xe6faff, at(trackCenter(s) + x, floor(s) + y - len / 2 + 0.5, -s, Math.PI, 0, 0));
  }
  // Crystals grow out of both walls, pointing at the run but staying out of it.
  const clusters = phone ? 26 : 56;
  for (let i = 0; i < clusters; i++) {
    const side = i % 2 ? 1 : -1;
    const s = t.start + 8 + ((t.end - t.start - 16) * (i + rnd(i) * 0.6)) / clusters;
    const x = trackCenter(s) + side * (TUNNEL_HALF + 0.6);
    const y = rimHeight(x, -s);
    for (let k = 0; k < 3; k++) {
      const len = 1.4 + rnd(i * 7 + k) * 3.2;
      const lean = side * (0.25 + k * 0.3);
      const m = at(x + side * k * 0.2, y + 0.2, -s + (k - 1) * 0.8, (k - 1) * 0.35, 0, lean);
      const gain = 1.1 + rnd(i + k * 11) * 1.5;
      l.glow.add(new THREE.CylinderGeometry(0.28, 0.2, len, 5, 1, true).translate(0, len / 2, 0), to.glow, m, gain);
      l.glow.add(new THREE.ConeGeometry(0.28, 0.6, 5, 1, true).translate(0, len + 0.3, 0), to.glow, m, gain * 1.5);
    }
  }
  mats.cave.emissive.set(to.glow).multiplyScalar(0.16).add(new THREE.Color(0x0c2c44));

  const g = assemble(l, mats);
  const mesh = new THREE.Mesh(cave.geometry(), mats.cave);
  mesh.receiveShadow = true;
  g.add(mesh);
  return g;
}

/** Inflatable arch with a chequered banner, for the start and the finish. */
export function buildArch(mats: Materials, s: number): THREE.Group {
  const l = layers();
  const x = trackCenter(s);
  const y = rimHeight(x, -s);
  const art = raceArt();
  if (art) {
    // The timber gate with the name across it. Only the finish flies the chequers.
    if (s > 50) stand(l, 'chequer', at(x, y + 10.6, -s));
    const g = assemble(l, mats);
    g.add(painted(art.arch.clone().scale((TRACK_HALF + 1.2) / 5.1, 2.5, 2.5).translate(x, y - 0.3, -s), art));
    return g;
  }
  const parts = 22;
  const p = (i: number) => {
    const a = (i / parts) * Math.PI;
    return v3(x + Math.cos(a) * (TRACK_HALF + 1), y - 0.4 + Math.pow(Math.max(0, Math.sin(a)), 0.6) * 9, -s);
  };
  for (let i = 0; i < parts; i++) {
    const a = p(i);
    const b = p(i + 1);
    const d = b.clone().sub(a);
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.clone().normalize()), v3(1, 1, 1));
    l.solid.add(new THREE.CapsuleGeometry(0.85, d.length() * 0.75, 4, 12), i % 2 ? 0xf4f6fa : 0xe3273a, m);
  }
  for (let i = -9; i <= 9; i++) {
    for (const row of [0, 1]) l.solid.add(new THREE.BoxGeometry(0.8, 0.8, 0.1), (i + row) % 2 ? 0x14161e : 0xf4f6fa, at(x + i * 0.8, y + 6.3 + row * 0.8, -s));
  }
  return assemble(l, mats);
}

export interface Lift {
  group: THREE.Group;
  path: THREE.Vector3[];
}

const LIFT_STEP = 55;
const LIFT_SIDES = [-1, -1, -1, 1, 1, 1];
export const LIFT_LENGTH = LIFT_STEP * (LIFT_SIDES.length - 1);

/** A chairlift that runs up one bank and crosses over the run halfway. */
export function buildLift(start: number, mats: Materials): Lift {
  const l = layers();
  const art = raceArt();
  const towers: THREE.BufferGeometry[] = [];
  const flip = rnd(start) < 0.5 ? 1 : -1;
  const path = LIFT_SIDES.map((side, i) => {
    const s = start + i * LIFT_STEP;
    // Towers stand back from the run, and further still where a frozen lake opens it out.
    const x = trackCenter(s) + side * flip * Math.max(27, halfAt(s) + 8);
    const ground = rimHeight(x, -s);
    const y = Math.max(rimHeight(trackCenter(s), -s) + 21, ground + 9);
    if (art) towers.push(art.tower.clone().scale(1.7 / TOWER_ARM, (y - ground) / TOWER_TOP, 0.8).translate(x, ground, -s));
    else {
      l.solid.beam(v3(x, ground - 2, -s), v3(x, y + 0.6, -s), 0.75, 0x55606e);
      l.solid.add(new THREE.BoxGeometry(4.4, 0.4, 0.5), 0xffb81f, at(x, y + 0.5, -s));
    }
    return v3(x, y, -s);
  });
  addStation(path[0]!, l, 1);
  addStation(path[path.length - 1]!, l, -1);
  for (let i = 0; i < path.length - 1; i++) {
    for (const o of [-1.7, 1.7]) l.solid.beam(v3(path[i]!.x + o, path[i]!.y, path[i]!.z), v3(path[i + 1]!.x + o, path[i + 1]!.y, path[i + 1]!.z), 0.09, 0x1c1f2a);
  }
  const group = assemble(l, mats);
  if (art) group.add(painted(mergeGeometries(towers)!, art));
  return { group, path };
}

/** A piece in the open mountain's paint. */
function painted(geo: THREE.BufferGeometry, art: RaceArt): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, art.wall);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// --- Secret lanes and boost snow ----------------------------------------------

/** The one tell for a hidden way through: a pane of cracked blue ice with light leaking out of the cracks. */
export const TELL = 0x7fe3ff;


/** The lane's frozen floor, its kicker, and scenery that says how it is hidden. The pane is built on its own. */
function addSecret(x: Section, l: Layers) {
  const plan = secretPlan(x);
  const pale = new THREE.Color(0xa8ecff);
  const deep = new THREE.Color(0x1477c4);
  const point = (s: number, u: number, lift = 0.06) => {
    const lane = secretAt(s);
    const px = (lane?.x ?? trackCenter(s)) + u * SECRET_HALF;
    return v3(px, rimHeight(px, -s) + rampHeight(px, -s) + lift, -s);
  };
  const tint = (p: THREE.Vector3) => {
    const n = Math.abs(wobble(p.x * 0.31, 0.7, p.z * 0.21));
    return deep.clone().lerp(pale, n < 0.09 ? 1 : 0.25 + n * 0.35);
  };
  // The stream: from where the lane has pulled away to where it starts to merge, skipping the hole.
  const from = plan.start + SECRET_IN * 0.5;
  const to = plan.end - SECRET_IN * 0.5;
  for (let s0 = from; s0 < to; s0 += 2.5) {
    const s1 = Math.min(to, s0 + 2.5);
    if (s1 > plan.hole && s0 < plan.holeEnd) continue;
    for (let j = 0; j < 6; j++) {
      const u0 = (j / 6) * 2 - 1;
      const u1 = ((j + 1) / 6) * 2 - 1;
      const [a, b, c, d] = [point(s0, u0), point(s0, u1), point(s1, u0), point(s1, u1)];
      l.ice.tri(a, b, c, tint(a), tint(b), tint(c)).tri(b, d, c, tint(b), tint(d), tint(c));
    }
  }
  // A hot strip along the lip, so the hole reads before you reach it.
  const lip = plan.hole - 0.6;
  const hot = new THREE.Color(TELL).multiplyScalar(1.6);
  for (let j = 0; j < 6; j++) {
    const u0 = (j / 6) * 2 - 1;
    const u1 = ((j + 1) / 6) * 2 - 1;
    const [a, b, c, d] = [point(lip, u0, 0.1), point(lip, u1, 0.1), point(lip + 0.6, u0, 0.1), point(lip + 0.6, u1, 0.1)];
    l.glow.tri(a, b, c, hot).tri(b, d, c, hot);
  }
  // Icicles hanging into the hole off both lips.
  for (const edge of [plan.hole, plan.holeEnd]) {
    for (let k = -3; k <= 3; k++) {
      const p = point(edge, k / 3.4, 0);
      const len = 1.4 + rnd(edge + k * 3.3) * 2.2;
      icicle(l.ice, p.x, p.y, p.z + (edge === plan.hole ? -0.3 : 0.3), len, edge + k * 3.3);
    }
  }
  if (x.kind === 'ice') {
    // Frozen arches over the creek, thin enough to see the sky through.
    for (let s = from + 14; s < to - 6; s += 26) {
      if (s > plan.hole - 14 && s < plan.holeEnd + 6) continue;
      const lane = secretAt(s);
      if (!lane) continue;
      const y = laneFloor(lane);
      const span = SECRET_HALF + SECRET_WALL + 0.6;
      const arch = new THREE.TorusGeometry(span, 0.35, 5, 18, Math.PI);
      l.ice.add(arch, 0xbdefff, at(lane.x, y + 2.2, -s));
      for (const side of [-1, 1]) l.ice.add(new THREE.ConeGeometry(0.25, 1.6, 5), 0xd8f6ff, at(lane.x + side * span * 0.55, y + 2.2 + span * 0.8, -s, Math.PI));
    }
  } else if (x.kind === 'slot') {
    // Broken rock lining both walls: a crack through the cliff.
    for (let s = from - 6; s < to + 6; s += 5) {
      const lane = secretAt(s);
      if (!lane || lane.w < 0.4) continue;
      for (const side of [-1, 1]) {
        const n = s * 1.7 + side * 5.1;
        const px = lane.x + side * (SECRET_HALF + SECRET_WALL + 0.4 + rnd(n) * 1.6);
        const size = 1.6 + rnd(n + 1) * 2.2;
        rock(l, px, rimHeight(px, -s), -s, size, n, zoneOf(zoneAt(s)).rock, 1.5 + rnd(n + 4) * 0.8);
      }
    }
  }
}

/** The cracked-ice pane across a lane's mouth. It shatters if you hit it fast enough. */
export function buildCurtain(x: Section, mats: Materials): THREE.Group {
  const l = layers();
  const plan = secretPlan(x);
  const s = curtainS(plan);
  const lane = secretAt(s)!;
  const floor = laneFloor(lane);
  const half = SECRET_HALF + 0.6;
  const tall = 3.6;
  // A fall of water stopped dead: columns grown together at the top, the gaps between them let the light out.
  const milk = new THREE.Color(0xe9f7ff);
  const deep = new THREE.Color(0x4fa9d8);
  const c = new THREE.Color();
  const tint = (p: THREE.Vector3) => c.copy(deep).lerp(milk, 0.35 + THREE.MathUtils.clamp((p.y - floor) / tall, 0, 1) * 0.5 + wobble(p.x * 1.7, p.y * 0.9, p.z) * 0.22);
  const count = 30;
  for (let i = 0; i < count; i++) {
    const n = s * 1.3 + i * 5.7;
    const u = (i + rnd(n) * 0.7) / count;
    const px = lane.x - half + u * 2 * half;
    // One in three reaches the ground and thickens again at its foot.
    const pillar = rnd(n + 1) < 0.4;
    const long = pillar ? tall + 0.3 : 1.2 + rnd(n + 2) * 2.2;
    const fat = 0.17 + rnd(n + 3) * 0.16;
    const g = new THREE.CylinderGeometry(fat, pillar ? fat * 0.8 : 0.015, long, 7, 7);
    const pos = g.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      const h = pos.getY(k) / long + 0.5;
      const bulge = (pillar ? 0.62 + 0.55 * (2 * h - 1) ** 2 : 1) * (1 + wobble(h * 6 + i, i * 1.7, pos.getX(k) * 3) * 0.22);
      pos.setXYZ(k, pos.getX(k) * bulge, pos.getY(k), pos.getZ(k) * bulge);
    }
    g.computeVertexNormals();
    l.ice.add(g, tint, at(px, floor + tall - long / 2 + 0.1, -s + (rnd(n + 4) - 0.5) * 0.45));
  }
  // The lip they hang from, buried in snow.
  for (let i = 0; i < 9; i++) {
    const px = lane.x - half + ((i + 0.5) / 9) * 2 * half;
    l.packed.add(new THREE.SphereGeometry(0.62, 9, 6), 0xf3f7fd, at(px, floor + tall + 0.12, -s, 0, i, 0, [1.05, 0.42 + rnd(s + i) * 0.16, 0.95]));
  }
  const crack = new THREE.Color(TELL).multiplyScalar(2.2);
  let px = lane.x - half * 0.8;
  let py = floor + 1.8;
  for (let k = 0; k < 9; k++) {
    const nx = Math.min(lane.x + half * 0.85, px + 0.9 + rnd(s * 3 + k) * 0.6);
    const ny = floor + 0.6 + rnd(s * 5 + k) * 2.6;
    l.glow.beam(v3(px, py, -s + 0.12), v3(nx, ny, -s + 0.12), 0.035, crack, 1);
    l.glow.beam(v3(px, py, -s - 0.12), v3(nx, ny, -s - 0.12), 0.035, crack, 1);
    px = nx;
    py = ny;
  }
  const g = assemble(l, mats);
  g.name = 'curtain';
  return g;
}

/** Boost snow: arrows sprayed on the piste, a light running down them the way you should go. */
export function buildPads(pads: BoostPad[], mats: Materials): THREE.Group | null {
  if (!pads.length) return null;
  const l = layers();
  for (const p of pads) {
    const strong = (p.power ?? 1) > 1;
    const on = (dx: number, ds: number, lift: number) => {
      const x = p.x + dx;
      const s = p.s + ds;
      return v3(x, rimHeight(x, -s) + rampHeight(x, -s) + lift, -s);
    };
    l.dye.ribbon((u, v) => on(u * PAD_HALF, v * PAD_LEN, 0.06), { long: PAD_LEN, wide: PAD_HALF, color: strong ? 0xff8a1f : 0x19c8ff, arrows: true, glow: strong ? 2.4 : 1.9, rows: 8, cols: 6 });
    for (const side of [-1, 1]) l.dye.ribbon((u, v) => on(side * (PAD_HALF + 0.12) + u * 0.12, v * PAD_LEN, 0.05), { long: PAD_LEN, wide: 0.12, color: strong ? 0xff8a1f : 0x19c8ff, glow: 0.8, rows: 8, cols: 1 });
  }
  return assemble(l, mats);
}

/**
 * A lift station where the rope turns: a snowed-up steel canopy over the bull wheel on four legs, a timber loading deck and
 * the operator's hut with its window lit. `dir` is +1 where the rope runs on downhill, -1 where it arrives.
 */
function addStation(top: THREE.Vector3, l: Layers, dir: number) {
  const s = -top.z;
  const ground = rimHeight(top.x, -s);
  const back = dir * -3.2; // the housing sits past the last span, so the rope wraps the wheel
  const z = top.z - back;
  for (const ox of [-2.3, 2.3]) {
    for (const oz of [-1.3, 1.3]) l.solid.beam(v3(top.x + ox, ground - 1.5, z + oz), v3(top.x + ox * 0.7, top.y + 0.4, z + oz * 0.7), 0.36, 0x55606e);
  }
  // The canopy, bowed across the rope: dark sheet with a red band low down, glass at both ends, snow lying on top.
  const bow = (w: number, low: number, high: number, deep: number) => {
    const sh = new THREE.Shape().moveTo(-w, low).lineTo(w, low);
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI;
      sh.lineTo(Math.sign(Math.cos(a)) * w * Math.abs(Math.cos(a)) ** 0.5, low + 0.5 + (high - low - 0.5) * Math.sin(a) ** 0.7);
    }
    return new THREE.ExtrudeGeometry(sh, { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2);
  };
  l.solid.add(bow(2.75, 0.4, 2.1, 5.2), 0x232c3d, at(top.x, top.y, z));
  l.solid.add(bow(2.79, 0.42, 1.02, 4.6), 0xb3202a, at(top.x, top.y, z));
  l.solid.add(bow(2.2, 0.85, 1.85, 5.26), 0x5d7288, at(top.x, top.y, z));
  l.solid.add(bow(2.5, 1.5, 2.42, 5.0), 0xf2f6fc, at(top.x, top.y, z));
  l.solid.add(new THREE.BoxGeometry(5.3, 0.25, 5), 0x2a2c33, at(top.x, top.y + 0.28, z));
  // The bull wheel, laid flat, with the rope round it at the same spread as the spans.
  l.solid.add(new THREE.TorusGeometry(1.7, 0.16, 6, 28), 0x1c1f2a, at(top.x, top.y, z, Math.PI / 2, 0, 0));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI;
    l.solid.beam(v3(top.x + Math.cos(a) * 1.6, top.y, z + Math.sin(a) * 1.6), v3(top.x - Math.cos(a) * 1.6, top.y, z - Math.sin(a) * 1.6), 0.1, 0x3a3f4c);
  }
  l.glow.add(new THREE.IcosahedronGeometry(0.25, 1), 0xff3b2a, at(top.x + 2.4, top.y + 2.5, z), 3);
  // Loading deck and the operator's hut beside it.
  l.solid.add(new THREE.BoxGeometry(6.5, 0.3, 4.4), 0x7a4d2b, at(top.x, ground + 0.25, z));
  l.solid.add(new THREE.BoxGeometry(6.6, 0.08, 4.5), 0xf4f8ff, at(top.x, ground + 0.43, z));
  const hx = top.x + 4.8;
  const hy = rimHeight(hx, z);
  const hut = at(hx, hy, z, 0, dir > 0 ? Math.PI : 0, 0, [1.3, 1.3, 1.3]);
  if (stand(l, 'ice_hut', hut)) {
    l.glow.add(new THREE.PlaneGeometry(0.46, 0.46), 0xffb75a, hut.clone().multiply(at(0.68, 1.42, 1.42)), 1.3);
    return;
  }
  l.solid.add(new THREE.BoxGeometry(2.6, 4.4, 2.6), 0x8a5a34, at(hx, hy + 0.9, z));
  l.solid.add(new THREE.BoxGeometry(3.1, 0.35, 3.1), 0xf7fbff, at(hx, hy + 3.25, z));
  l.glow.add(new THREE.BoxGeometry(1.7, 0.9, 2.7), 0xffc866, at(hx, hy + 2.2, z), 1.8);
}
