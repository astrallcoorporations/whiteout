import * as THREE from 'three';
import { hash, type Field } from './field';
import type { Clear } from './scatter';

/** Something is waiting under the snow. You only see its pulse, and you only find out what it is by riding over it. */
export type Find = 'cache' | 'talon' | 'feather';

interface Spot {
  at: THREE.Vector3;
  find: Find;
  open: boolean;
}

/** How likely each one is, out of 1. */
const ODDS: [Find, number][] = [['cache', 0.55], ['talon', 0.25], ['feather', 0.2]];
const REACH = 3.4; // metres either side that count as riding over it
const ROOM = 64; // most there can be on one map
const SEEN = 240; // how far off the beacon picks one up

function draw(): Find {
  let q = Math.random();
  for (const [find, share] of ODDS) if ((q -= share) < 0) return find;
  return 'cache';
}

export class Buried {
  readonly mesh: THREE.InstancedMesh;
  private spots: Spot[] = [];
  private open: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private aim: Spot | null = null;

  constructor(field: Field, along: (z: number) => number, uTime: { value: number }) {
    const n = new THREE.Vector3();
    const tilt: number[] = [];
    for (let i = 0; i < 52; i++) {
      const z = 2470 - i * 90 + hash(i, 1, 701) * 24;
      if (z < -2180) break;
      for (let k = 0; k < 6; k++) {
        const x = along(z) + (hash(i, k, 702) > 0 ? 1 : -1) * (9 + 62 * (hash(i, k, 703) * 0.5 + 0.5));
        const y = field.height(x, z);
        field.normal(x, z, n, 3);
        if (y < field.lake + 14 || n.y < 0.78 || field.maskAt(x, z, 1) > 0.3) continue;
        this.spots.push({ at: new THREE.Vector3(x, y, z), find: 'cache', open: false });
        tilt.push(-n.x / n.y, -n.z / n.y);
        break;
      }
    }
    this.own = this.spots;
    const count = ROOM;
    // A ring lying on the snow, and a faint shaft of light standing in it.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0, -1, 0, 1, 1, 0, 1, -1, 1, 1, 1, 1, 1], 3));
    geo.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
    geo.setAttribute('tilt', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
    this.open = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    geo.setAttribute('open', this.open);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec2 tilt; attribute float open;
        varying vec3 vQ; varying float vFade, vSeed;
        void main(){
          vec3 at = instanceMatrix[3].xyz;
          vQ = position;
          vec3 to = cameraPosition - at;
          float d = length(to);
          vSeed = fract(at.x * 0.137 + at.z * 0.071);
          vFade = (1.0 - open) * (1.0 - smoothstep(260.0, 420.0, d));
          vec3 p = position.z < 0.5
            ? at + vec3(position.x * 4.6, 0.22 + dot(position.xy * 4.6, tilt), position.y * 4.6)
            : at + normalize(vec3(to.z, 0.0, -to.x)) * position.x * (0.55 + d * 0.0035) + vec3(0.0, position.y * 11.0, 0.0);
          gl_Position = vFade > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime; varying vec3 vQ; varying float vFade, vSeed;
        void main(){
          float t = fract(uTime * 0.62 + vSeed);
          float a;
          if (vQ.z < 0.5) {
            float r = length(vQ.xy);
            float ring = smoothstep(0.09, 0.0, abs(r - t)) * (1.0 - t);
            float late = fract(t + 0.5);
            ring += smoothstep(0.06, 0.0, abs(r - late)) * (1.0 - late) * 0.6;
            a = ring * 0.8 + exp(-r * r * 16.0) * (0.35 + 0.5 * exp(-t * 5.0));
            a *= smoothstep(1.0, 0.86, r);
          } else {
            a = exp(-vQ.x * vQ.x * 7.0) * pow(1.0 - vQ.y, 1.7) * (0.16 + 0.42 * exp(-t * 4.0));
          }
          gl_FragColor = vec4(vec3(0.30, 0.86, 1.65) * a * vFade, 1.0);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, count);
    this.tilt = geo.getAttribute('tilt') as THREE.InstancedBufferAttribute;
    this.lay(tilt);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  private own: Spot[];
  private tilt: THREE.InstancedBufferAttribute;

  private lay(tilt: number[]) {
    const m = new THREE.Matrix4();
    this.spots.forEach((s, i) => {
      this.mesh.setMatrixAt(i, m.makeTranslation(s.at.x, s.at.y, s.at.z));
      this.tilt.setXY(i, tilt[i * 2]!, tilt[i * 2 + 1]!);
    });
    this.mesh.count = this.spots.length;
    this.mesh.instanceMatrix.needsUpdate = this.tilt.needsUpdate = true;
  }

  /** Bury these instead of the mountain's own. Null brings those back. */
  use(field: Field, places: { x: number; z: number }[] | null) {
    this.spots = places ? places.slice(0, ROOM).map((p) => ({ at: new THREE.Vector3(p.x, field.height(p.x, p.z), p.z), find: draw(), open: false })) : this.own;
    const n = new THREE.Vector3();
    this.lay(this.spots.flatMap((s) => (field.normal(s.at.x, s.at.z, n, 3), [-n.x / n.y, -n.z / n.y])));
    (this.open.array as Float32Array).fill(0);
    this.open.needsUpdate = true;
    this.aim = null;
  }

  /** Keep rocks and trees off them. */
  get clear(): Clear[] {
    return this.spots.map((s) => ({ x: s.at.x, z: s.at.z, r: 11 }));
  }

  /** Bury everything again for a new run. `first` is what the first one dug up will be, for someone who never has. */
  reset(on: boolean, first?: Find) {
    this.mesh.visible = on;
    this.first = first;
    this.aim = null;
    for (const s of this.spots) {
      s.find = draw();
      s.open = false;
    }
    (this.open.array as Float32Array).fill(0);
    this.open.needsUpdate = true;
  }

  private first: Find | undefined;

  /** What they have just ridden over, if anything. */
  dig(at: THREE.Vector3): Spot | null {
    if (!this.mesh.visible) return null;
    for (const [i, s] of this.spots.entries()) {
      if (s.open || Math.abs(s.at.z - at.z) > REACH || Math.hypot(s.at.x - at.x, s.at.z - at.z) > REACH || at.y - s.at.y > 1.6) continue;
      s.open = true;
      if (this.first) s.find = this.first;
      this.first = undefined;
      this.open.setX(i, 1);
      this.open.needsUpdate = true;
      if (this.aim === s) this.aim = null;
      return s;
    }
    return null;
  }

  /** The nearest one still down the hill, held on to until it is passed. */
  ahead(at: THREE.Vector3): THREE.Vector3 | null {
    if (!this.mesh.visible) return null;
    if (this.aim && (this.aim.open || this.aim.at.z > at.z + 4)) this.aim = null;
    if (!this.aim) {
      let best = SEEN;
      for (const s of this.spots) {
        if (s.open || s.at.z > at.z - 14) continue;
        const d = s.at.distanceTo(at);
        if (d < best) {
          best = d;
          this.aim = s;
        }
      }
    }
    return this.aim?.at ?? null;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.mat.dispose();
  }
}
