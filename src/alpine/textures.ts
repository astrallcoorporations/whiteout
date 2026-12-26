import * as THREE from 'three';

/** Tiling noise on a grid of `cells`, 0..1. */
function tile(n: number, cells: number, seed: number): Float32Array {
  const g = new Float32Array(cells * cells);
  let s = seed * 7919 + 13;
  for (let i = 0; i < g.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) | 0;
    g[i] = ((s >>> 8) & 0xffff) / 0xffff;
  }
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * cells;
      const v = (y / n) * cells;
      const i = u | 0;
      const j = v | 0;
      let fx = u - i;
      let fy = v - j;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const a = g[j * cells + i]!;
      const b = g[j * cells + ((i + 1) % cells)]!;
      const c = g[((j + 1) % cells) * cells + i]!;
      const d = g[((j + 1) % cells) * cells + ((i + 1) % cells)]!;
      out[y * n + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  return out;
}

function layers(n: number, from: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(n * n);
  let a = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const t = tile(n, from << o, seed + o);
    for (let i = 0; i < out.length; i++) out[i] = out[i]! + t[i]! * a;
    sum += a;
    a *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / sum;
  return out;
}

export function setTiling(tex: THREE.Texture, aniso = 4) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function pack(n: number, get: (i: number) => [number, number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) data.set(get(i).map((v) => Math.max(0, Math.min(255, Math.round(v * 255)))), i * 4);
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  return setTiling(tex) as THREE.DataTexture;
}

/** Three unrelated layers of soft noise, for clouds and mist. */
export function noiseTexture(): THREE.Texture {
  const n = 256;
  const a = layers(n, 4, 6, 1);
  const b = layers(n, 4, 6, 21);
  const c = layers(n, 8, 5, 41);
  const wide = (v: number) => (v - 0.5) * 1.9 + 0.5;
  return pack(n, (i) => [wide(a[i]!), wide(b[i]!), wide(c[i]!), 1]);
}

/** Stand-ins until the painted surfaces arrive: normal xy, height, and a last channel (snow: sparkle, rock: tone). */
export function snowStandIn(): THREE.Texture {
  const n = 256;
  const h = layers(n, 4, 6, 61, 0.55);
  return pack(n, (i) => {
    const x = i % n;
    const y = (i / n) | 0;
    const dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!;
    const dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
    const s = Math.imul(i ^ 0x5bd1e995, 0x27d4eb2d) >>> 0;
    return [0.5 - dx * 2.2, 0.5 - dy * 2.2, h[i]!, s % 1000 > 975 ? 0.4 + (s % 600) / 1000 : 0];
  });
}

export function rockStandIn(): THREE.Texture {
  const n = 512;
  const a = layers(n, 4, 7, 81, 0.6);
  const b = layers(n, 3, 5, 101, 0.55);
  const h = a.map((v, i) => {
    const r = 1 - Math.abs(v - 0.5) * 4;
    return Math.max(0, Math.min(1, 0.55 * (1 - Math.max(0, r) ** 3) + 0.45 * b[i]!));
  });
  return pack(n, (i) => {
    const x = i % n;
    const y = (i / n) | 0;
    const dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!;
    const dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
    return [0.5 - dx * 1.6, 0.5 - dy * 1.6, h[i]!, 0.35 + b[i]! * 0.65];
  });
}

/** One byte per texel. */
export function byteMap(data: Uint8Array<ArrayBuffer>, w: number, h: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  tex.unpackAlignment = 1;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
