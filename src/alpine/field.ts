import * as THREE from 'three';
import { fetchBig } from '../asset';

/** A shaped lip of wind-packed snow to jump from. `yaw` points the way it throws you. */
export interface Kicker {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  height: number;
  /** Other things snow can be piled into. A jump when it does not say. */
  shape?: 'roller' | 'mound' | 'bowl' | 'pipe';
}

const BUCKET = 48;
/** Metres between the points of the finest snow that is drawn. */
export const FINEST = 1.5;

/** How far from its middle a pile of snow changes the ground. */
export const reachOf = (k: Kicker) => (!k.shape ? k.length * 3.4 + k.width : k.shape === 'mound' || k.shape === 'bowl' ? k.length : k.length / 2 + k.width * 1.8);

/** Smooth random hills, -1..1, the same every time. */
function noise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(xi, zi, seed);
  const b = hash(xi + 1, zi, seed);
  const c = hash(xi, zi + 1, seed);
  const d = hash(xi + 1, zi + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

export function hash(x: number, z: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 2147483648 - 1;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The mountain as numbers: one height for every spot, used by the mesh, the skis and everything that stands on it.
 * x is east, z is south, y is metres above the sea. The run drops north, toward -z.
 */
export class Field {
  n = 0;
  size = 0;
  cell = 0;
  half = 0;
  lake = 0;
  h = new Float32Array(0);
  /** Sky visibility, rock, forest. RGBA, `m` across. */
  mask = new Uint8ClampedArray(0);
  m = 0;
  private kicks = new Map<number, Kicker[]>();
  kickers: Kicker[] = [];

  async load(progress: (share: number) => void): Promise<void> {
    const [heights, image] = await Promise.all([fetchBig('alpine_height.bin').then(unpack), fetchBig('alpine_mask.png')]);
    progress(0.5);
    const view = new DataView(heights);
    this.n = view.getUint32(4, true);
    this.size = view.getFloat32(8, true);
    this.lake = view.getFloat32(12, true);
    this.half = this.size / 2;
    this.cell = this.size / this.n;
    const n = this.n;
    const low = new Uint8Array(heights, 16, n * n);
    const high = new Uint8Array(heights, 16 + n * n, n * n);
    this.h = new Float32Array(n * n);
    let first = 0;
    for (let r = 0; r < n; r++) {
      let step = 0;
      let q = 0;
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const d = ((low[i]! | (high[i]! << 8)) << 16) >> 16;
        if (c === 0) q = first += d;
        else q += step = c === 1 ? d : step + d;
        this.h[i] = q / 8;
      }
    }
    const bitmap = await createImageBitmap(image, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    this.m = bitmap.width;
    this.mask = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    progress(1);
  }

  /** Everything piled up on the mountain, in place of whatever was there. */
  setKickers(list: Kicker[]) {
    this.kickers = [...list];
    this.kicks.clear();
    for (const k of list) {
      const reach = reachOf(k);
      for (let x = Math.floor((k.x - reach) / BUCKET); x <= Math.floor((k.x + reach) / BUCKET); x++)
        for (let z = Math.floor((k.z - reach) / BUCKET); z <= Math.floor((k.z + reach) / BUCKET); z++) {
          const key = x * 4096 + z;
          const at = this.kicks.get(key);
          if (at) at.push(k);
          else this.kicks.set(key, [k]);
        }
    }
  }

  /** The broad shape only: a smooth surface through the 8 m grid. */
  base(x: number, z: number): number {
    const { n, h } = this;
    const gx = Math.min(n - 3.001, Math.max(1, (x + this.half) / this.cell - 0.5));
    const gz = Math.min(n - 3.001, Math.max(1, (z + this.half) / this.cell - 0.5));
    const ix = gx | 0;
    const iz = gz | 0;
    const t = gx - ix;
    const s = gz - iz;
    const t2 = t * t;
    const s2 = s * s;
    const ax = (1 - t) * (1 - t) * (1 - t);
    const dx = t2 * t;
    const bx = 3 * dx - 6 * t2 + 4;
    const cx = 6 - ax - bx - dx;
    const az = (1 - s) * (1 - s) * (1 - s);
    const dz = s2 * s;
    const bz = 3 * dz - 6 * s2 + 4;
    const cz = 6 - az - bz - dz;
    let i = (iz - 1) * n + ix - 1;
    let sum = az * (ax * h[i]! + bx * h[i + 1]! + cx * h[i + 2]! + dx * h[i + 3]!);
    i += n;
    sum += bz * (ax * h[i]! + bx * h[i + 1]! + cx * h[i + 2]! + dx * h[i + 3]!);
    i += n;
    sum += cz * (ax * h[i]! + bx * h[i + 1]! + cx * h[i + 2]! + dx * h[i + 3]!);
    i += n;
    sum += dz * (ax * h[i]! + bx * h[i + 1]! + cx * h[i + 2]! + dx * h[i + 3]!);
    return sum / 36;
  }

  /** Channel 0 sky, 1 rock, 2 forest, each 0..1. */
  maskAt(x: number, z: number, channel: 0 | 1 | 2): number {
    const { m, mask } = this;
    const k = this.size / m;
    const gx = Math.min(m - 1.001, Math.max(0, (x + this.half) / k - 0.5));
    const gz = Math.min(m - 1.001, Math.max(0, (z + this.half) / k - 0.5));
    const ix = gx | 0;
    const iz = gz | 0;
    const fx = gx - ix;
    const fz = gz - iz;
    const i = (iz * m + ix) * 4 + channel;
    const j = i + m * 4;
    return ((mask[i]! * (1 - fx) + mask[i + 4]! * fx) * (1 - fz) + (mask[j]! * (1 - fx) + mask[j + 4]! * fx) * fz) / 255;
  }

  /** The snow you stand on. `spacing` leaves out bumps too small for a mesh that coarse. */
  height(x: number, z: number, spacing = 0): number {
    let y = this.base(x, z);
    if (spacing > 14) return y;
    const dry = smooth(this.lake + 1, this.lake + 14, y);
    if (dry > 0) {
      const rock = this.maskAt(x, z, 1);
      const soft = (1 - rock) * dry;
      y += noise(x / 37, z / 37, 3) * 0.85 * soft;
      if (rock > 0.02 && spacing < 7) {
        const a = 1 - Math.abs(noise(x / 21 + y * 0.012, z / 21, 11));
        y += (a * a - 0.45) * 5.5 * rock * dry;
      }
      if (spacing < 5) y += noise(x / 14.5, z / 14.5, 5) * (0.09 * soft + 1.2 * rock * dry);
      if (spacing < 2.5) y += noise(x / 5.6, z / 5.6, 7) * (0.02 * soft + 0.55 * rock * dry);
    }
    const near = this.kicks.get(Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET));
    if (near) for (const k of near) y += lip(k, x, z);
    return y;
  }

  /**
   * The snow as it is drawn close to you: flat between points `FINEST` metres apart. In a hollow, such as the foot of a
   * ramp's side, that lies above the true curve, so whoever stands there has to stand on this instead.
   */
  drawn(x: number, z: number): number {
    const u = x / FINEST;
    const v = z / FINEST;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const at = (p: number, q: number) => this.height((i + p) * FINEST, (j + q) * FINEST, FINEST);
    const p = at(0, 0);
    const q = at(1, 0);
    const r = at(0, 1);
    const s = at(1, 1);
    // Whichever way the square is split in two, the higher of them.
    const one = a + b < 1 ? p + (q - p) * a + (r - p) * b : s + (r - s) * (1 - a) + (q - s) * (1 - b);
    const two = a > b ? p + (q - p) * a + (s - q) * b : p + (r - p) * b + (s - r) * a;
    return Math.max(one, two);
  }

  /** On the last few metres of a ramp, where it is meant to throw you. */
  onLip(x: number, z: number): boolean {
    const near = this.kicks.get(Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET));
    if (!near) return false;
    for (const k of near) {
      if (k.shape) continue;
      const dx = x - k.x;
      const dz = z - k.z;
      const s = Math.sin(k.yaw);
      const c = Math.cos(k.yaw);
      const along = -dx * s - dz * c;
      if (along > -2.2 && along < 1 && Math.abs(dx * c - dz * s) < k.width * 0.5) return true;
    }
    return false;
  }

  normal(x: number, z: number, out: THREE.Vector3, e = 0.7): THREE.Vector3 {
    return out
      .set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e))
      .normalize();
  }

  /** Normals of the broad shape for the whole range, for distant shading that never pops. */
  normalMap(): THREE.DataTexture {
    const { n, h, cell } = this;
    const data = new Uint16Array(n * n * 2);
    const half = THREE.DataUtils.toHalfFloat;
    for (let r = 0; r < n; r++) {
      const up = Math.max(0, r - 1) * n;
      const down = Math.min(n - 1, r + 1) * n;
      for (let c = 0; c < n; c++) {
        const l = Math.max(0, c - 1);
        const q = Math.min(n - 1, c + 1);
        const sx = ((h[up + q]! - h[up + l]! + h[down + q]! - h[down + l]!) * 0.25 + (h[r * n + q]! - h[r * n + l]!) * 0.5) / (2 * cell);
        const sz = ((h[down + l]! - h[up + l]! + h[down + q]! - h[up + q]!) * 0.25 + (h[down + c]! - h[up + c]!) * 0.5) / (2 * cell);
        const k = 1 / Math.sqrt(1 + sx * sx + sz * sz);
        data[(r * n + c) * 2] = half(-sx * k);
        data[(r * n + c) * 2 + 1] = half(-sz * k);
      }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  maskMap(): THREE.DataTexture {
    const tex = new THREE.DataTexture(new Uint8Array(this.mask.buffer), this.m, this.m, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * How high the shade of the mountains reaches above every spot, for a sun in this direction. Walks the grid once,
   * away from the sun, carrying the shadow line down as it goes.
   */
  shade(sun: THREE.Vector3): Float32Array {
    const { n, h, cell } = this;
    const out = new Float32Array(n * n).fill(-1e4);
    const flat = Math.hypot(sun.x, sun.z) || 1e-4;
    const ux = sun.x / flat;
    const uz = sun.z / flat;
    const rows = Math.abs(uz) >= Math.abs(ux);
    const main = rows ? uz : ux;
    const side = (rows ? ux : uz) / Math.abs(main);
    const fall = (cell / Math.abs(main)) * (sun.y / flat);
    const from = main < 0 ? 0 : n - 1;
    const dir = main < 0 ? 1 : -1;
    const at = rows ? (a: number, b: number) => a * n + b : (a: number, b: number) => b * n + a;
    for (let k = 1; k < n; k++) {
      const a = from + dir * k;
      const p = a - dir;
      for (let b = 0; b < n; b++) {
        const g = b + side;
        const i = Math.floor(g);
        if (i < 0 || i >= n - 1) continue;
        const f = g - i;
        const u = at(p, i);
        const v = at(p, i + 1);
        const s = Math.max(h[u]!, out[u]!) * (1 - f) + Math.max(h[v]!, out[v]!) * f;
        out[at(a, b)] = s - fall;
      }
    }
    return out;
  }

  /** Bilinear read of a map the size of the height grid. */
  read(map: Float32Array, x: number, z: number): number {
    const { n } = this;
    const gx = Math.min(n - 1.001, Math.max(0, (x + this.half) / this.cell - 0.5));
    const gz = Math.min(n - 1.001, Math.max(0, (z + this.half) / this.cell - 0.5));
    const ix = gx | 0;
    const iz = gz | 0;
    const fx = gx - ix;
    const fz = gz - iz;
    const i = iz * n + ix;
    return (map[i]! * (1 - fx) + map[i + 1]! * fx) * (1 - fz) + (map[i + n]! * (1 - fx) + map[i + n + 1]! * fx) * fz;
  }
}

/** Height a kicker adds here. Rises to a lip, then drops away in front of it. */
function lip(k: Kicker, x: number, z: number): number {
  const dx = x - k.x;
  const dz = z - k.z;
  const s = Math.sin(k.yaw);
  const c = Math.cos(k.yaw);
  const along = -dx * s - dz * c; // ahead of the lip is positive
  const across = Math.abs(dx * c - dz * s);
  if (k.shape) return pile(k, along, across);
  // Sides you can ride up or slide off, not walls.
  const edge = 1 - smooth(k.width * 0.36, k.width * 0.36 + Math.max(k.width * 0.26, k.height * 1.35), across);
  if (edge <= 0) return 0;
  const nose = k.height * 0.9;
  if (along < -k.length) return 0;
  if (along > 0) {
    // Behind the lip: a drop, a flat table, then a landing that falls away steeper than the hill, so big air comes down soft.
    const knuckle = k.length * 1.15;
    const rise = k.height * 0.42 * smooth(nose, knuckle, along) * (1 - smooth(knuckle, k.length * 3.1, along));
    return edge * (k.height * (1 - smooth(0, nose, along)) + rise);
  }
  // An even curve up to the lip, like a shaped park jump: it loads your legs all the way and lets go at the top.
  const t = 1 + along / k.length;
  return k.height * edge * t * t * smooth(0, 0.18, t);
}

/** The other shapes: a train of waves, a hill, a hollow, and a trench with walls you can ride up. */
function pile(k: Kicker, along: number, across: number): number {
  const { length, width, height } = k;
  switch (k.shape) {
    case 'roller': {
      const t = along / length + 0.5;
      if (t <= 0 || t >= 1) return 0;
      return height * (0.5 - 0.5 * Math.cos(t * Math.PI * 6)) * (1 - smooth(width * 0.38, width * 0.7, across));
    }
    case 'mound':
    case 'bowl': {
      const r = Math.hypot(along, across) / length;
      if (r >= 1) return 0;
      const f = (1 - r * r) ** 2;
      return k.shape === 'mound' ? height * f : -height * f;
    }
    default: {
      const ends = smooth(-length / 2, -length / 2 + 16, along) * (1 - smooth(length / 2 - 16, length / 2, along));
      if (ends <= 0) return 0;
      const flat = width * 0.26;
      const wall = width * 0.56;
      let y = -0.4;
      if (across > wall) y = 0.6 * (1 - smooth(wall + 1.5, wall + width * 0.6, across));
      else if (across > flat) {
        const t = ((across - flat) / (wall - flat)) * 0.94;
        y += (1 - Math.sqrt(1 - t * t)) / (1 - Math.sqrt(1 - 0.94 * 0.94));
      }
      return height * y * ends;
    }
  }
}

async function unpack(blob: Blob): Promise<ArrayBuffer> {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  // Some hosts undo the gzip on the way.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return blob.arrayBuffer();
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
