import * as THREE from 'three';
import { loadStowKitPack } from '../loadStowKitPack';
import type { Zone } from '../zones';
import { rnd } from './build';

/** Photographed surfaces (Poly Haven, CC0), shared by everything on the mountain. */
export interface Surfaces {
  cliff: THREE.Texture;
  stone: THREE.Texture;
  fir: THREE.Texture;
}

let surfaces: Promise<Surfaces> | null = null;

export function loadSurfaces(): Promise<Surfaces> {
  surfaces ??= loadStowKitPack('default').then(async (pack) => {
    const [cliff, stone, fir] = await Promise.all([pack.loadTexture('cliff'), pack.loadTexture('stone'), pack.loadTexture('fir_bough')]);
    for (const t of [cliff, stone]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    for (const t of [cliff, stone, fir]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 2;
      t.needsUpdate = true;
    }
    return { cliff, stone, fir };
  });
  return surfaces;
}

/** Mid grey until the real one arrives, so materials never need recompiling. */
export const blankTexture = (): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/** Rock seen from the side: flat projections blended by which way the face points. */
export const ROCK_GLSL = `
  uniform sampler2D tRock;
  vec3 rockTex(vec3 p, vec3 n, float scale){
    vec3 w = pow(abs(n), vec3(4.0)) + 1e-4;
    w /= w.x + w.y + w.z;
    return texture2D(tRock, p.zy * scale).rgb * w.x + texture2D(tRock, p.xz * scale).rgb * w.y + texture2D(tRock, p.xy * scale).rgb * w.z;
  }
  // Close detail over broad shapes, so it never reads as a repeating tile.
  vec3 rockFaceAt(vec3 p, vec3 n){
    vec3 near_ = rockTex(p, n, 0.23);
    return mix(near_, near_ * near_ * 5.0, 0.35) * (0.4 + texture2D(tRock, vec2(p.z + p.x, p.y) * 0.041 + 0.37).rgb * 2.6);
  }
  // Lean the normal by how the brightness changes, which is close enough to real relief.
  vec3 rockBump(vec3 n, vec3 pos, float h, float amount){
    vec3 dx = dFdx(pos), dy = dFdy(pos);
    vec3 r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1);
    // Far away one pixel covers a whole boulder of detail, and bumps turn into noise.
    amount *= 1.0 - smoothstep(14.0, 60.0, length(pos));
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - amount * grad);
  }`;

/** Boulders and rock towers. Vertex colour carries the tint; snow settles on whatever faces up. */
export function stoneMaterial(rock: { value: THREE.Texture }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['tRock'] = rock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockN;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        mat4 toWorld = modelMatrix;
        #ifdef USE_INSTANCING
          toWorld = modelMatrix * instanceMatrix;
        #endif
        vRockPos = (toWorld * vec4(position, 1.0)).xyz;
        // Towers are stretched many times taller than wide, so the normals have to be squashed to match.
        vec3 stretch = vec3(dot(toWorld[0].xyz, toWorld[0].xyz), dot(toWorld[1].xyz, toWorld[1].xyz), dot(toWorld[2].xyz, toWorld[2].xyz));
        vRockN = normalize(mat3(toWorld) * (normal / stretch));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockN;\n${ROCK_GLSL}\nfloat rockLight = 0.0;`)
      .replace(
        '#include <color_fragment>',
        `vec3 wn = normalize(vRockN);
        vec3 face = rockFaceAt(vRockPos * 1.6, wn);
        rockLight = dot(face, vec3(0.4, 0.4, 0.2));
        // Mostly the colour of this mountain, with some of the stone's own.
        vec3 tint = mix(vColor.rgb * (0.5 + rockLight * 5.5), face * 2.0, 0.22);
        float lies = smoothstep(0.34, 0.56, wn.y + (rockLight - 0.15) * 0.5);
        diffuseColor.rgb = mix(tint, vec3(0.86, 0.91, 1.0), lies);
        rockLight *= 1.0 - lies;`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = rockBump(normal, -vViewPosition, rockLight, 0.35);');
  };
  return mat;
}

const FOLIAGE: Record<string, [number, number, number]> = {
  'Blue Summit': [1.9, 1.85, 1.7],
  'Aurora Night': [1.5, 1.75, 1.95],
  'Ember Ridge': [1.35, 1.0, 0.92],
};

type Corner = [x: number, y: number, z: number, u: number, v: number, shade: number];

/** A fir built from cut-out boughs, about 6 m tall at scale 1. Far ones are three crossed cards. */
export function firGeometry(zone: Zone, near: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const tint = FOLIAGE[zone.name] ?? [1, 1, 1];
  const n = new THREE.Vector3();
  const put = ([x, y, z, u, v, shade]: Corner) => {
    pos.push(x, y, z);
    // Lit as one soft cone rather than as dozens of separate cards.
    const r = Math.hypot(x, z) || 1;
    n.set((x / r) * 0.75, 0.75, (z / r) * 0.75).normalize();
    nor.push(n.x, n.y, n.z);
    uv.push(u, v);
    col.push(tint[0] * shade, tint[1] * shade, tint[2] * shade);
  };
  const quad = (a: Corner, b: Corner, c: Corner, d: Corner) => [a, b, c, a, c, d].forEach(put);
  // The sheet holds two boughs side by side: light frost, then heavy snow. v = 0 is the tip.
  const sheet = (snowy: boolean) => (snowy ? 0.5 : 0);

  const cards = near ? 2 : 3;
  const half = near ? 1.15 : 2;
  for (let i = 0; i < cards; i++) {
    const a = (i / cards) * Math.PI + 0.3;
    const cx = Math.cos(a) * half;
    const cz = Math.sin(a) * half;
    const u = sheet(i % 2 === 0);
    quad([-cx, 0.4, -cz, u, 1, 0.5], [cx, 0.4, cz, u + 0.5, 1, 0.5], [cx * 0.62, 3.2, cz * 0.62, u + 0.5, 0.5, 0.8], [-cx * 0.62, 3.2, -cz * 0.62, u, 0.5, 0.8]);
    quad([-cx * 0.62, 3.2, -cz * 0.62, u, 0.5, 0.8], [cx * 0.62, 3.2, cz * 0.62, u + 0.5, 0.5, 0.8], [cx * 0.1, 6.7, cz * 0.1, u + 0.36, 0.04, 1.1], [-cx * 0.1, 6.7, -cz * 0.1, u + 0.14, 0.04, 1.1]);
  }
  for (let k = 0; near && k < 8; k++) {
    const f = k / 7;
    const boughs = k < 5 ? 6 : 4;
    const y = 1 + f * 4.1;
    for (let i = 0; i < boughs; i++) {
      const a = ((i + k * 0.43 + rnd(k * 13 + i) * 0.35) / boughs) * Math.PI * 2;
      const len = THREE.MathUtils.lerp(2.15, 0.7, f) * (0.85 + rnd(k * 7 + i * 3) * 0.3);
      const wide = len * 0.52;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const u = sheet(rnd(k * 5 + i * 11) > 0.45);
      const row = (r: number, drop: number, w: number, v: number, shade: number): [Corner, Corner] => [
        [dx * r - dz * w, y - drop, dz * r + dx * w, u, v, shade],
        [dx * r + dz * w, y - drop, dz * r - dx * w, u + 0.5, v, shade],
      ];
      // Out from the trunk, then drooping under its own weight.
      const r0 = row(0.05, 0, wide, 1, 0.42);
      const r1 = row(len * 0.55, len * 0.06, wide, 0.45, 0.85);
      const r2 = row(len, len * 0.38, wide * 0.9, 0, 1.15);
      quad(r0[0], r0[1], r1[1], r1[0]);
      quad(r1[0], r1[1], r2[1], r2[0]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export function firMaterial(map: THREE.Texture): THREE.MeshLambertMaterial {
  // A little light of their own, from the bright snow and sky all round, so firs in shade keep their green and their
  // snow instead of going black. Scaled by the bough texture, so the detail stays.
  return new THREE.MeshLambertMaterial({
    map,
    vertexColors: true,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x5a6e78),
    emissiveMap: map,
    emissiveIntensity: 0.75,
  });
}
