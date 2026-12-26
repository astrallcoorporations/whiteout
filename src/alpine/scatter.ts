import * as THREE from 'three';
import { hash, type Field } from './field';

/** Where things stand on the mountain. Worked out from the terrain once, the same every time. */
export interface Tree {
  x: number;
  y: number;
  z: number;
  /** Which of the four firs, how tall against the model, and which way it is turned. */
  kind: number;
  scale: number;
  turn: number;
  /** Share of sun on the foot and on the top. */
  low: number;
  high: number;
  /** Cleared to make room for something. */
  gone?: boolean;
}

export interface Rock {
  x: number;
  y: number;
  z: number;
  kind: number;
  scale: number;
  turn: number;
  tilt: THREE.Vector3;
  gone?: boolean;
}

export const CELL = 256;

/** Metres tall at scale 1, and the crown's radius. Matches the models. */
export const FIR_TALL = [16.5, 15, 13.5, 5.2];
export const FIR_WIDE = [2.9, 2.6, 1.7, 1.25];

export interface Clear {
  x: number;
  z: number;
  r: number;
}

/** The area with real trees in it. Beyond, the forest is painted on the slopes. */
export const WOODS = { x0: -3300, x1: 3300, z0: -4700, z1: 3100 };

/** Smooth lumps, 0..1, `size` metres across. */
function lumps(x: number, z: number, size: number, seed: number): number {
  const u = x / size;
  const v = z / size;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = (u - i) ** 2 * (3 - 2 * (u - i));
  const b = (v - j) ** 2 * (3 - 2 * (v - j));
  const low = hash(i, j, seed) * (1 - a) + hash(i + 1, j, seed) * a;
  const high = hash(i, j + 1, seed) * (1 - a) + hash(i + 1, j + 1, seed) * a;
  return (low * (1 - b) + high * b) * 0.5 + 0.5;
}

/** Height above the lake where the firs thin out, and where they stop. */
const TREELINE = [1520, 2150] as const;

/** The woods that wall the run in on both sides: tall, close together, with glades to dive into. */
function line(field: Field, clear: Clear[], step: number, along: (z: number) => number, out: Tree[]) {
  const rows = Math.floor((2650 + 2300) / step);
  const n = new THREE.Vector3();
  for (let j = 0; j < rows; j++) {
    const z = -2300 + (j + 0.5) * step;
    const mid = along(z);
    const count = Math.floor(330 / step);
    for (let i = -count; i <= count; i++) {
      const px = mid + (i + hash(i, j, 411) * 0.45) * step;
      const pz = z + hash(i, j, 412) * 0.45 * step;
      const off = Math.abs(px - mid);
      const edge = 18 + 26 * lumps(px, pz, 90, 413);
      if (off < edge) continue;
      const y = field.height(px, pz);
      const up = y - field.lake;
      if (up < 9) continue;
      // Right beside the run there is nearly always something to ski past.
      const near = 1 - THREE.MathUtils.smoothstep(off, 45, 110);
      const wood = THREE.MathUtils.smoothstep(lumps(px, pz, 150, 414) * 0.7 + lumps(px, pz, 52, 415) * 0.3, 0.36 - near * 0.12, 0.56 - near * 0.06);
      const want = wood * (1 - THREE.MathUtils.smoothstep(off, 210, 330)) * (1 - THREE.MathUtils.smoothstep(up, TREELINE[0], TREELINE[1]) * 0.94);
      if (hash(i, j, 416) * 0.5 + 0.5 > want * 0.86) continue;
      if (field.maskAt(px, pz, 1) > 0.42 || field.normal(px, pz, n, 4).y < 0.72) continue;
      if (clear.some((c) => (c.x - px) ** 2 + (c.z - pz) ** 2 < c.r * c.r)) continue;
      const q = hash(i, j, 417) * 0.5 + 0.5;
      const rim = off < edge + 9;
      const kind = q > (rim ? 0.62 : 0.88) ? 3 : q < 0.34 ? 0 : q < 0.64 ? 1 : 2;
      const scale = (0.78 + 0.56 * (hash(i, j, 418) * 0.5 + 0.5)) * (kind === 3 ? 1.1 : 1.04) * (1 - THREE.MathUtils.smoothstep(up, TREELINE[0] - 200, TREELINE[1]) * 0.35);
      out.push({ x: px, y: y - 0.25, z: pz, kind, scale, turn: hash(i, j, 419) * Math.PI, low: 1, high: 1 });
    }
  }
}

export function plant(field: Field, clear: Clear[], step: number, along: (z: number) => number): Tree[] {
  const out: Tree[] = [];
  line(field, clear, step * 0.6, along, out);
  const { x0, x1, z0, z1 } = WOODS;
  for (let j = 0; j * step + z0 < z1; j++)
    for (let i = 0; i * step + x0 < x1; i++) {
      const r = hash(i, j, 401) * 0.5 + 0.5;
      const x = x0 + (i + 0.5 + hash(i, j, 402) * 0.46) * step;
      const z = z0 + (j + 0.5 + hash(i, j, 403) * 0.46) * step;
      const f = field.maskAt(x, z, 2);
      if (f < 0.06 || r > f * 1.12 + 0.02) continue;
      if (field.maskAt(x, z, 1) > 0.42) continue;
      if (z < 2350 && z > -2300 && Math.abs(x - along(z)) < 300) continue;
      let ok = true;
      for (const c of clear) if ((c.x - x) ** 2 + (c.z - z) ** 2 < c.r * c.r) ok = false;
      if (!ok) continue;
      const q = hash(i, j, 404) * 0.5 + 0.5;
      // Young trees at the edge of the wood, old ones inside it.
      const kind = q > 0.55 + f * 0.36 ? 3 : q < 0.3 ? 0 : q < 0.56 ? 1 : 2;
      const scale = (0.72 + 0.5 * (hash(i, j, 405) * 0.5 + 0.5)) * (kind === 3 ? 1.1 : 0.72 + 0.34 * Math.min(1, f * 1.4));
      out.push({ x, y: field.height(x, z) - 0.25, z, kind, scale, turn: hash(i, j, 406) * Math.PI, low: 1, high: 1 });
    }
  return out;
}

/** Cliff bands beside the run: a few big rocks shoulder to shoulder, half buried, where the hill would break through its snow. */
export function crags(field: Field, clear: Clear[], along: (z: number) => number): Rock[] {
  const out: Rock[] = [];
  const n = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let z = 2360;
  for (let i = 0; z > -2150; i++) {
    z -= 74 + 34 * hash(i, 1, 521);
    const side = hash(i, 2, 521) > (i % 2 ? 0.35 : -0.35) ? 1 : -1;
    let from = 25 + 12 * (hash(i, 3, 521) * 0.5 + 0.5);
    // Step back from the jumps, not away altogether.
    while (from < 70 && clear.some((c) => (c.x - along(z) - side * from) ** 2 + (c.z - z) ** 2 < (c.r + 3) ** 2)) from += 6;
    const many = 2 + Math.floor((hash(i, 4, 521) * 0.5 + 0.5) * 3.99);
    for (let k = 0; k < many; k++) {
      const scale = (1.05 + 0.85 * (hash(i, k, 522) * 0.5 + 0.5)) * (k === many - 1 ? 0.7 : 1);
      const pz = z - k * 8.2 * scale;
      const px = along(pz) + side * (from + k * 2.4 + 2.5 * hash(i, k, 523));
      if (clear.some((c) => (c.x - px) ** 2 + (c.z - pz) ** 2 < (c.r + 3) ** 2)) continue;
      const y = field.height(px, pz);
      if (y < field.lake + 12) continue;
      field.normal(px, pz, n, 5);
      out.push({ x: px, y: y - 1.35 * scale, z: pz, kind: Math.floor((hash(i, k, 524) * 0.5 + 0.5) * 3.99), scale, turn: hash(i, k, 525) * Math.PI, tilt: n.clone().lerp(up, 0.35).normalize() });
    }
  }
  return out;
}

export function strew(field: Field, clear: Clear[], along: (z: number) => number): Rock[] {
  const out: Rock[] = [];
  const n = new THREE.Vector3();
  const step = 34;
  for (let z = -2350; z < 2700; z += step)
    for (let x = -1150; x < 1250; x += step) {
      const i = Math.round(x / step);
      const j = Math.round(z / step);
      const px = x + hash(i, j, 501) * step * 0.48;
      const pz = z + hash(i, j, 502) * step * 0.48;
      const rock = field.maskAt(px, pz, 1);
      const chance = 0.018 + Math.max(0, 1 - Math.abs(rock - 0.35) * 3.2) * 0.4;
      if (hash(i, j, 503) * 0.5 + 0.5 > chance) continue;
      const off = Math.abs(px - along(pz));
      if (off < 26) continue;
      if (clear.some((c) => (c.x - px) ** 2 + (c.z - pz) ** 2 < c.r * c.r)) continue;
      const y = field.height(px, pz);
      if (y < field.lake + 8) continue;
      field.normal(px, pz, n, 4);
      const q = hash(i, j, 504) * 0.5 + 0.5;
      const big = q < 0.62;
      const scale = big ? 0.45 + 0.75 * (hash(i, j, 505) * 0.5 + 0.5) : 0.7 + 0.8 * (hash(i, j, 505) * 0.5 + 0.5);
      out.push({ x: px, y: y - (big ? 0.7 : 0.15) * scale, z: pz, kind: big ? Math.floor(q / 0.155) % 4 : 4 + (Math.floor(q * 97) % 3), scale, turn: hash(i, j, 506) * Math.PI, tilt: n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.45).normalize() });
    }
  return out;
}

/** The long blue shadows of single things, drawn into one map of the riding area. */
export class Cast {
  readonly box = new THREE.Vector4(-1700, -3000, 3500, 5700);
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array<ArrayBuffer>;
  constructor(private field: Field, private metres: number) {
    this.w = Math.round(this.box.z / metres / 4) * 4;
    this.h = Math.round(this.box.w / metres);
    this.data = new Uint8Array(this.w * this.h).fill(255);
  }

  /** Something `tall` metres high and `wide` metres in radius, thinner toward the top when `cone`. */
  add(x: number, y: number, z: number, tall: number, wide: number, sun: THREE.Vector3, cone: boolean, dark = 0.86) {
    const flat = Math.hypot(sun.x, sun.z);
    const dx = -sun.x / flat;
    const dz = -sun.z / flat;
    const rise = sun.y / flat;
    const m = this.metres;
    const kx = this.w / this.box.z;
    const kz = this.h / this.box.w;
    const longest = Math.min(210, (tall / rise) * 1.9);
    for (let t = 0; t < longest; t += m * 0.9) {
      const cx = x + dx * t;
      const cz = z + dz * t;
      const at = this.field.base(cx, cz) + t * rise - y;
      if (at > tall) break;
      if (at < -6) continue;
      const share = Math.max(0, at) / tall;
      // The sun is not a point: shadows soften the further they fall.
      const soft = 0.45 + t * 0.012;
      const r = (cone ? wide * (share < 0.1 ? 0.35 + share * 6.5 : 1.06 * (1 - share) + 0.04) : wide) + soft * 0.4;
      const depth = dark * Math.min(1, (r / soft) * 0.8) * (1 - share * 0.35) * (1 - Math.max(0, t - 90) / 260);
      const reach = Math.ceil((r + soft) / m);
      const u = (cx - this.box.x) * kx - 0.5;
      const v = (cz - this.box.y) * kz - 0.5;
      const iu = Math.round(u);
      const iv = Math.round(v);
      for (let b = -reach; b <= reach; b++)
        for (let a = -reach; a <= reach; a++) {
          const px = iu + a;
          const pz = iv + b;
          if (px < 0 || pz < 0 || px >= this.w || pz >= this.h) continue;
          const ox = (px - u) * m;
          const oz = (pz - v) * m;
          const across = Math.abs(ox * dz - oz * dx);
          const ahead = Math.abs(ox * dx + oz * dz);
          if (ahead > m * 0.8) continue;
          const k = Math.min(1, Math.max(0, (r + soft * 0.5 - across) / soft));
          if (k <= 0) continue;
          const lit = 255 * (1 - depth * k);
          const i = pz * this.w + px;
          if (lit < this.data[i]!) this.data[i] = lit;
        }
    }
  }
}
