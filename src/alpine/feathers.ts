import * as THREE from 'three';
import { hash, type Field } from './field';
import type { Solids } from './rider';

interface Feather {
  at: THREE.Vector3;
  line: number;
  taken: boolean;
}

const WIDE = 2.6; // metres to the side that still take one
const TALL = 3.4;
const SHOWN = 330;
/** A rider at a good pace, for drawing the arc of feathers over a jump. */
const PACE = 27;
const FALL = 15.5;

/** One long feather, curved along its spine, standing on its quill. */
function feather(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const v = i / n;
    const wide = 0.27 * Math.sin(Math.PI * Math.min(1, v * 0.93 + 0.07)) ** 0.7 * (v < 0.16 ? 0.16 : 1);
    const bend = 0.34 * v * v;
    for (const s of [-1, 0, 1]) {
      pos.push(s * wide * (s > 0 ? 0.72 : 1) + bend * 0.55, v * 1.25 - 0.62, Math.abs(s) * wide * 0.35 - bend * 0.4);
      uv.push(s, v);
    }
    if (i < n) for (const k of [0, 1]) index.push(i * 3 + k, i * 3 + k + 1, i * 3 + k + 3, i * 3 + k + 3, i * 3 + k + 1, i * 3 + k + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Golden feathers in lines down the mountain. Follow one and it takes you through the good turns and over the jumps. */
export class Feathers {
  readonly mesh: THREE.InstancedMesh;
  private spots: Feather[] = [];
  private gone: THREE.InstancedBufferAttribute;
  /** How many of each line there are, and how many you have. */
  private size: number[] = [];
  private got: number[] = [];

  constructor(field: Field, solids: Solids, along: (z: number) => number, uTime: { value: number }) {
    const put = (line: number, x: number, y: number, z: number) => {
      if (solids.near(x, z)?.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 2.6 && y < s.y + s.tall)) return;
      this.spots.push({ at: new THREE.Vector3(x, y, z), line, taken: false });
      this.size[line] = (this.size[line] ?? 0) + 1;
    };
    const n = new THREE.Vector3();
    let line = 0;
    // Up to every jump, off the lip and down the other side.
    const taken: number[] = [];
    for (const k of field.kickers) {
      const c = Math.cos(k.yaw);
      const s = Math.sin(k.yaw);
      const at = (d: number, side = 0) => [k.x - s * d + c * side, k.z - c * d - s * side] as const;
      for (const d of [-58, -47, -36, -25, -14]) {
        const [x, z] = at(d, Math.sin(d * 0.075) * 3.5);
        put(line, x, field.height(x, z) + 1, z);
      }
      const [ax, az] = at(-1.6);
      const [bx, bz] = at(-0.2);
      const rise = (field.height(bx, bz) - field.height(ax, az)) / 1.4;
      const y0 = field.height(bx, bz);
      const flat = PACE / Math.hypot(1, rise);
      for (let i = 1; i <= 5; i++) {
        const t = i * 0.3;
        const [x, z] = at(flat * t);
        const y = y0 + flat * rise * t - 0.5 * FALL * t * t + 1.1;
        put(line, x, Math.max(y, field.height(x, z) + 1), z);
      }
      taken.push(k.z);
      line++;
    }
    // And between them, long S turns from one side of the run to the other.
    for (let z = 2120; z > -2180; z -= 132) {
      if (taken.some((k) => z - 100 < k + 66 && z > k - 74)) continue;
      const turn = hash(Math.round(z), 1, 951) > 0 ? 1 : -1;
      const off = hash(Math.round(z), 2, 951) * 14;
      for (let i = 0; i < 10; i++) {
        const pz = z - i * 10;
        const x = along(pz) + off + Math.sin(i * 0.62) * turn * 15;
        field.normal(x, pz, n, 3);
        if (n.y < 0.72 || field.maskAt(x, pz, 1) > 0.35) continue;
        put(line, x, field.height(x, pz) + 1, pz);
      }
      line++;
    }
    const geo = feather();
    this.gone = new THREE.InstancedBufferAttribute(new Float32Array(this.spots.length), 1);
    geo.setAttribute('gone', this.gone);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float gone; uniform float uTime;
        varying vec2 vUv; varying vec3 vN, vTo; varying float vSeed;
        void main(){
          vec3 at = instanceMatrix[3].xyz;
          float d = distance(at, cameraPosition);
          if (gone > 0.5 || d > ${SHOWN.toFixed(1)}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vSeed = fract(at.x * 0.137 + at.z * 0.071);
          float a = uTime * 1.7 + at.z * 0.05;
          mat3 r = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a));
          // Bigger the further off, or a line of them is lost against the snow.
          vec3 p = r * position * (1.0 + min(d, 220.0) * 0.011);
          p.y += sin(uTime * 2.1 + at.z * 0.09) * 0.12;
          vUv = uv; vN = r * normal; vTo = cameraPosition - at - p;
          gl_Position = projectionMatrix * viewMatrix * vec4(at + p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime; varying vec2 vUv; varying vec3 vN, vTo; varying float vSeed;
        void main(){
          vec3 n = normalize(vN); vec3 v = normalize(vTo);
          float face = abs(dot(n, v));
          // Barbs running up and out from the quill, with a nick or two in the edge.
          float barb = 0.82 + 0.18 * sin((vUv.y * 46.0 - abs(vUv.x) * 9.0));
          float quill = smoothstep(0.13, 0.04, abs(vUv.x));
          vec3 c = mix(vec3(2.6, 1.05, 0.05), vec3(4.6, 2.5, 0.30), vUv.y * 0.6 + face * 0.4) * barb;
          c = mix(c, vec3(6.0, 4.4, 1.9), quill * 0.7);
          c += vec3(2.4, 1.5, 0.5) * pow(face, 14.0) * 0.8;
          c += vec3(3.0, 2.0, 0.8) * smoothstep(0.93, 1.0, sin(uTime * 2.6 + vSeed * 40.0 - vUv.y * 3.0)) * 0.6;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.spots.length);
    const m = new THREE.Matrix4();
    this.spots.forEach((s, i) => this.mesh.setMatrixAt(i, m.makeTranslation(s.at.x, s.at.y, s.at.z)));
    this.mesh.frustumCulled = false;
    this.reset(false);
  }

  /** Put them all back. */
  reset(on: boolean) {
    this.mesh.visible = on;
    this.got = this.size.map(() => 0);
    for (const s of this.spots) s.taken = false;
    (this.gone.array as Float32Array).fill(0);
    this.gone.needsUpdate = true;
  }

  /** The ones just ridden through. `last` on the one that finishes its line. */
  take(at: THREE.Vector3, was: THREE.Vector3): { at: THREE.Vector3; count: number; last: boolean } | null {
    if (!this.mesh.visible) return null;
    const low = Math.min(at.z, was.z) - WIDE * 0.6;
    const high = Math.max(at.z, was.z) + WIDE * 0.6;
    for (const [i, s] of this.spots.entries()) {
      if (s.taken || s.at.z < low || s.at.z > high || Math.abs(s.at.x - at.x) > WIDE || Math.abs(s.at.y - at.y - 0.8) > TALL) continue;
      s.taken = true;
      this.gone.setX(i, 1);
      this.gone.needsUpdate = true;
      const count = (this.got[s.line] = this.got[s.line]! + 1);
      return { at: s.at, count, last: count === this.size[s.line] };
    }
    return null;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
