import * as THREE from 'three';
import { FACE, FRONT_HALF, type Boulder } from './Avalanche';
import { CREST } from './SkiPhysics';
import { rimHeight, trackCenter } from './terrain';
import { ZONES } from './zones';
import { wobble } from './world/build';
import { rockGeometry } from './world/props';
import { loadRaceArt } from './world/alpine';
import { plainSheet, stoneMaterial } from './world/realism';
import { SUN_DIR } from './world/sky';

const HALF = FRONT_HALF;
const DEPTH = 85;
const MAX_BOULDERS = 16;
const WALL = 23; // height of the front over the run
const BANK_WALL = 11; // and how much taller it stands up the sides
const WALL_ROWS = 18;

type Spawn = (
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  size: number,
  life: number,
  alpha?: number,
  grow?: number,
  drag?: number,
) => void;

/** Light the slide shares with the rest of the mountain. */
export interface SlideLight {
  sun: THREE.Color;
  sky: THREE.Color;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
}

const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

/** Same swell the physics uses for a rider on top of the slide. */
const swell = (x: number, z: number) => Math.sin(z / 13) * 0.7 + Math.sin(x / 7 + z / 29) * 0.4;

/**
 * Boiling powder. The surface is a plain curtain; the billows are cut into it here, rolling up and over,
 * with deep blue creases between lobes so it reads as a moving mass and not a white shape.
 */
function cloudMaterial(phone: boolean, bed = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    defines: { OCTAVES: phone ? 4 : 5, ...(bed ? { BED: 1 } : {}) },
    uniforms: {
      time: { value: 0 },
      power: { value: 0 },
      toSun: { value: SUN_DIR },
      sunTint: { value: new THREE.Color(1, 1, 1) },
      skyTint: { value: new THREE.Color(0.6, 0.75, 1) },
      fogTint: { value: new THREE.Color(1, 1, 1) },
      fogRange: { value: new THREE.Vector2(90, 460) },
    },
    vertexShader: `
      attribute vec2 sheet; // metres across, and 0 at the foot to 1 over the back
      uniform float time;
      varying vec2 vSheet; varying vec3 vWorld; varying vec3 vNormal2;
      void main(){
        vSheet = sheet;
        vNormal2 = normal;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vSheet; varying vec3 vWorld; varying vec3 vNormal2;
      uniform float time, power; uniform vec3 toSun, sunTint, skyTint, fogTint; uniform vec2 fogRange;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      // Rounded lobes with sharp creases, like cauliflower.
      float billow(vec2 p){
        float a = 0.55, s = 0.0;
        for (int i = 0; i < OCTAVES; i++){
          float n = abs(noise(p) * 2.0 - 1.0);
          s += a * n;
          p = p * 2.07 + vec2(13.7, 5.1);
          a *= 0.48;
        }
        return s;
      }
      void main(){
        // Snow is thrown up the face and folds over the top, faster where it is taller.
        #ifdef BED
          vec2 p = vec2(vSheet.x * 0.15, vSheet.y * 0.13 - time * 0.5);
        #else
          vec2 p = vec2(vSheet.x * 0.15, vSheet.y * 4.6 - time * 1.25);
        #endif
        p.x += sin(vSheet.y * 0.7 + vSheet.x * 0.2 + time * 0.7) * 0.16;
        const float e = 0.045;
        float h = billow(p);
        float hx = billow(p + vec2(e, 0.0));
        float hy = billow(p + vec2(0.0, e));
        vec3 n = normalize(vNormal2);
        if (!gl_FrontFacing) n = -n;
        vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
        vec3 up = cross(n, across);
        n = normalize(n - (across * (hx - h) + up * (hy - h)) / e * 0.5);

        float lit = clamp(dot(n, toSun) * 0.6 + 0.45, 0.0, 1.0);
        float crease = smoothstep(0.06, 0.4, h);
        // Dark at the foot, where it is chewing up the ground.
        float foot = smoothstep(0.0, 0.3, vSheet.y);
        vec3 shade = skyTint * vec3(0.16, 0.24, 0.42);
        vec3 col = mix(shade, sunTint * 0.5 + skyTint * 0.42, lit * (0.3 + 0.7 * crease));
        col += sunTint * pow(lit, 4.0) * crease * 0.22;
        #ifndef BED
          col *= 0.42 + 0.58 * foot * (0.6 + 0.4 * crease);
        #endif

        // Torn, wispy crown instead of a cut edge.
        #ifdef BED
          float crown = 1.0;
        #else
          float crown = 1.0 - smoothstep(0.66, 1.0, vSheet.y + (0.36 - h) * 0.8);
        #endif
        float side = 1.0 - smoothstep(${(HALF - 12).toFixed(1)}, ${HALF.toFixed(1)}, abs(vSheet.x));
        float alpha = crown * side * smoothstep(0.0, 0.5, power);
        if (alpha < 0.02) discard;
        float far = smoothstep(fogRange.x, fogRange.y, distance(cameraPosition, vWorld));
        gl_FragColor = vec4(mix(col, fogTint, far * 0.85), alpha);
      }`,
  });
}

/**
 * The surface of the slide as a shallow liquid. Height and speed live on a grid that rides along with the
 * front: waves spread, pile up against the banks, run forward and break, instead of following a script.
 */
class Swash {
  static readonly W = 40;
  static readonly D = 24;
  private h = new Float32Array(Swash.W * Swash.D);
  private v = new Float32Array(Swash.W * Swash.D);
  private next = new Float32Array(Swash.W * Swash.D);
  private spare = 0;

  step(dt: number, time: number, slope: (off: number) => number) {
    this.spare = Math.min(0.05, this.spare + dt);
    while (this.spare >= 1 / 60) {
      this.spare -= 1 / 60;
      this.tick(1 / 60, time, slope);
    }
  }

  private tick(dt: number, time: number, slope: (off: number) => number) {
    const { W, D } = Swash;
    const { h, v, next } = this;
    for (let i = 0; i < D; i++) {
      for (let j = 0; j < W; j++) {
        const k = i * W + j;
        const here = h[k]!;
        const l = h[j > 0 ? k - 1 : k]!;
        const r = h[j < W - 1 ? k + 1 : k]!;
        const f = h[i > 0 ? k - W : k]!;
        const b = h[i < D - 1 ? k + W : k]!;
        v[k] = (v[k]! + ((l + r + f + b - 4 * here) * 95 - here * 5) * dt) * (1 - 0.7 * dt);
      }
    }
    // New snow keeps arriving from behind in heaps, and the steep sides pour into the middle.
    for (let j = 0; j < W; j++) {
      const off = (j / (W - 1)) * 2 - 1;
      const heap = Math.sin(time * 2.3 + j * 0.55) + Math.sin(time * 3.7 - j * 0.31 + 1.3) + Math.sin(time * 1.1 + j * 0.13) * 1.4;
      v[(D - 4) * W + j]! += heap * 26 * dt;
      v[j]! += Math.abs(slope(off)) * 9 * dt * (0.6 + Math.sin(time * 5 + j));
    }
    // Everything on the surface runs forward faster than the front itself, so waves climb over it.
    for (let i = 0; i < D; i++) {
      const from = Math.min(D - 1.001, i + 16 * dt);
      const a = Math.floor(from);
      const u = from - a;
      for (let j = 0; j < W; j++) {
        const k = i * W + j;
        next[k] = h[a * W + j]! * (1 - u) + h[(a + 1) * W + j]! * u + v[k]! * dt;
      }
    }
    for (let k = 0; k < h.length; k++) h[k] = Math.max(-3.2, Math.min(4.5, next[k]!));
  }

  /** Metres above the resting surface. `across` runs -1..1 and `back` 0..1 from the front. */
  at(across: number, back: number): number {
    const { W, D } = Swash;
    const x = Math.max(0, Math.min(W - 1.001, ((across + 1) / 2) * (W - 1)));
    const y = Math.max(0, Math.min(D - 1.001, back * (D - 1)));
    const j = Math.floor(x);
    const i = Math.floor(y);
    const u = x - j;
    const w = y - i;
    const k = i * W + j;
    return (this.h[k]! * (1 - u) + this.h[k + 1]! * u) * (1 - w) + (this.h[k + W]! * (1 - u) + this.h[k + W + 1]! * u) * w;
  }
}

interface Chunk {
  off: number;
  phase: number;
  rate: number;
  r: number;
}

/** The slide: a churning wall, the bed behind it that you can ride on, and blocks thrown out in front. */
export class AvalancheView {
  readonly group = new THREE.Group();

  private wall: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private wallCols: number;
  private body: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private rows: number;
  private cols: number;
  private chunks: Chunk[] = [];
  private blocks: THREE.InstancedMesh;
  private rocks: THREE.InstancedMesh;
  private blockMat = new THREE.MeshStandardMaterial({ color: 0xe4edff, roughness: 1, flatShading: true });
  private stone = { value: plainSheet() as THREE.Texture };
  private rockMat = stoneMaterial(this.stone);

  private swash = new Swash();
  private power = 0;
  /** 0 a breaking wall, 1 laid flat because someone is riding it. */
  private flat = 0;
  private lastFront = 0;
  private debt = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private e = new THREE.Euler();

  constructor(private phone: boolean) {
    this.wallCols = phone ? 44 : 72;
    const wall = new THREE.BufferGeometry();
    const points = (this.wallCols + 1) * (WALL_ROWS + 1);
    const sheet = new Float32Array(points * 2);
    for (let i = 0, k = 0; i <= WALL_ROWS; i++) {
      for (let j = 0; j <= this.wallCols; j++, k++) {
        sheet[k * 2] = (j / this.wallCols) * 2 * HALF - HALF;
        sheet[k * 2 + 1] = i / WALL_ROWS;
      }
    }
    wall.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
    wall.setAttribute('sheet', new THREE.BufferAttribute(sheet, 2));
    wall.setIndex(grid(WALL_ROWS, this.wallCols));
    this.wall = new THREE.Mesh(wall, cloudMaterial(phone));
    this.wall.frustumCulled = false;
    this.wall.renderOrder = 2;

    this.cols = phone ? 18 : 30;
    this.rows = phone ? 14 : 22;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((this.rows + 1) * (this.cols + 1) * 3), 3));
    const bed = new Float32Array((this.rows + 1) * (this.cols + 1) * 2);
    for (let i = 0, k = 0; i <= this.rows; i++) {
      for (let j = 0; j <= this.cols; j++, k++) {
        bed[k * 2] = (j / this.cols) * 2 * HALF - HALF;
        bed[k * 2 + 1] = (i / this.rows) ** 2 * DEPTH;
      }
    }
    geo.setAttribute('sheet', new THREE.BufferAttribute(bed, 2));
    geo.setIndex(grid(this.rows, this.cols));
    this.body = new THREE.Mesh(geo, cloudMaterial(phone, true));
    this.body.frustumCulled = false;
    this.body.renderOrder = 1;

    const count = phone ? 34 : 60;
    for (let i = 0; i < count; i++) {
      this.chunks.push({
        off: ((i * 0.618034) % 1) * 2 * 44 - 44,
        phase: Math.random(),
        rate: 0.55 + Math.random() * 0.5,
        r: 0.35 + Math.random() * Math.random() * 1.7,
      });
    }
    this.blocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), this.blockMat, count);
    this.blocks.frustumCulled = false;
    this.blocks.castShadow = true;

    this.rocks = new THREE.InstancedMesh(rockGeometry(ZONES[0]!, true), this.rockMat, MAX_BOULDERS);
    this.rocks.count = 0;
    void loadRaceArt().then((a) => (this.stone.value = a.crag)).catch(() => undefined);
    this.rocks.castShadow = true;
    this.rocks.frustumCulled = false;

    this.body.visible = this.wall.visible = this.blocks.visible = false;
    this.group.add(this.body, this.wall, this.blocks, this.rocks);
  }

  light(l: SlideLight) {
    for (const { uniforms: u } of [this.wall.material, this.body.material]) {
      (u['sunTint']!.value as THREE.Color).copy(l.sun);
      (u['skyTint']!.value as THREE.Color).copy(l.sky);
      (u['fogTint']!.value as THREE.Color).copy(l.fog);
      (u['fogRange']!.value as THREE.Vector2).set(l.fogNear, l.fogFar);
    }
  }

  update(dt: number, time: number, active: boolean, riding: boolean, front: number, lead: (off: number) => number, spawn: Spawn): void {
    if (active && this.power === 0) this.power = 1; // it is already coming down when you first see it, far up the hill
    // Swell in when it starts and slump away when it ends, instead of popping.
    this.power = THREE.MathUtils.clamp(this.power + (active ? dt * 0.9 : -dt * 0.8), 0, 1);
    this.flat += ((riding ? 1 : 0) - this.flat) * (1 - Math.exp(-dt * 4));
    this.body.visible = this.wall.visible = this.blocks.visible = this.power > 0.001;
    if (!this.body.visible) return;
    if (active) this.lastFront = front;
    const f = this.lastFront;

    this.swash.step(dt, time, (across) => (lead(across * HALF + 3) - lead(across * HALF - 3)) / 6);
    this.shapeBody(f, time, lead);
    this.shapeWall(f, time, lead);
    this.tumble(f, time, lead);
    for (const { uniforms: u } of [this.wall.material, this.body.material]) {
      u['time']!.value = time;
      u['power']!.value = this.power;
    }

    // Powder blown off the front and the flanks, thickest where the rider can see it.
    this.debt = Math.min(14, this.debt + dt * (this.phone ? 55 : 130) * this.power);
    for (; this.debt >= 1; this.debt--) {
      const off = (Math.random() * 2 - 1) * (HALF - 14);
      const s = f + lead(off) + Math.random() * 5;
      const x = trackCenter(s) + off;
      // Spray comes off the crests.
      const crest = this.swash.at(off / HALF, 0.1);
      const y = rimHeight(x, -s) + Math.random() * 9 + Math.max(0, crest) * 2.5;
      spawn(x, y, -s, (Math.random() - 0.5) * 12, 4 + Math.random() * 10, -(22 + Math.random() * 26), 3 + Math.random() * 4.5, 0.8 + Math.random() * 0.9, 0.7, 1.7, 0.7);
    }
  }

  setBoulders(list: Boulder[]): void {
    const n = Math.min(MAX_BOULDERS, list.length);
    for (let i = 0; i < n; i++) {
      const b = list[i]!;
      this.p.set(b.x, b.y + b.r, b.z);
      this.q.setFromEuler(this.e.set(-b.spin, b.rot, 0, 'XYZ'));
      this.rocks.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(b.r)));
    }
    this.rocks.count = n;
    this.rocks.visible = n > 0;
    this.rocks.instanceMatrix.needsUpdate = true;
  }

  /** The breaking front: bulges forward at chest height, curls back over itself at the top. */
  private shapeWall(front: number, time: number, lead: (off: number) => number) {
    const pos = this.wall.geometry.getAttribute('position') as THREE.BufferAttribute;
    let k = 0;
    for (let i = 0; i <= WALL_ROWS; i++) {
      const v = i / WALL_ROWS;
      const up = Math.pow(Math.sin(v * Math.PI * 0.5), 0.85);
      const bulge = Math.sin(v * Math.PI) * FACE - v * v * 15;
      for (let j = 0; j <= this.wallCols; j++, k++) {
        const off = (j / this.wallCols) * 2 * HALF - HALF;
        const bank = smooth(Math.abs(off), 14, 34);
        // Big slow lobes shoulder past each other along the front.
        const lobe = wobble(off * 0.075, v * 0.9 - time * 0.55, time * 0.22);
        const chop = wobble(off * 0.21 + 3, v * 1.8 - time * 1.1, time * 0.4);
        const s = front + lead(off) + (bulge + this.swash.at(off / HALF, v * 0.2) * 0.9 * Math.sin(v * Math.PI * 0.8) + (lobe * 2.4 + chop * 1.2) * Math.sin(v * Math.PI * 0.8)) * this.power;
        const x = trackCenter(s) + off;
        const full = WALL + bank * BANK_WALL + lobe * 4 + Math.sin(time * 1.3 + off * 0.12) * 1.2;
        // Laid low under a rider, so they can see where they are going.
        const wave = this.swash.at(off / HALF, 0.05 + v * 0.3);
        const tall = lerp(full + wave * 1.7, 2 + bank * 9, this.flat) * this.power;
        pos.setXYZ(k, x, rimHeight(x, -s) - 0.8 + tall * up + chop * v * 1.3, -s);
      }
    }
    pos.needsUpdate = true;
    this.wall.geometry.computeVertexNormals();
  }

  private shapeBody(front: number, time: number, lead: (off: number) => number) {
    const pos = this.body.geometry.getAttribute('position') as THREE.BufferAttribute;
    let k = 0;
    for (let i = 0; i <= this.rows; i++) {
      const u = i / this.rows;
      const back = u * u * DEPTH; // finer rows at the front
      for (let j = 0; j <= this.cols; j++, k++) {
        const off = (j / this.cols) * 2 * HALF - HALF;
        const bank = smooth(Math.abs(off), 14, 34);
        const s = front + lead(off) - back;
        const x = trackCenter(s) + off;
        const rise = smooth(back, -1, 9) * (1 - smooth(back, DEPTH * 0.7, DEPTH));
        const chop = this.swash.at(off / HALF, u * u) * 1.25 * (1 - this.flat * 0.7) + swell(x, -s) + wobble(off * 0.16, s * 0.1 - time * 1.5, time * 0.7) * bank * 1.8;
        const lip = 1 - smooth(Math.abs(off), HALF - 8, HALF);
        pos.setXYZ(k, x, rimHeight(x, -s) - 0.4 + (CREST + 0.4 + bank * 4.5 + chop) * rise * this.power * lip, -s);
      }
    }
    pos.needsUpdate = true;
    this.body.geometry.computeVertexNormals();
  }

  /** Blocks of snow spat out of the front, bounding down ahead of it. */
  private tumble(front: number, time: number, lead: (off: number) => number) {
    this.chunks.forEach((c, i) => {
      const t = (c.phase + time * c.rate) % 1;
      const s = front + lead(c.off) + t * 26 - 2;
      const x = trackCenter(s) + c.off + Math.sin(c.phase * 40) * t * 5;
      const hop = Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * 6.5;
      const size = c.r * this.power * Math.min(1, t * 8) * Math.min(1, (1 - t) * 4);
      this.p.set(x, rimHeight(x, -s) + c.r * 0.6 + hop, -s);
      this.q.setFromEuler(this.e.set(-time * 9 * c.rate + c.phase * 9, c.phase * 20, time * 3 * c.rate));
      this.blocks.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(Math.max(0.001, size))));
    });
    this.blocks.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.wall, this.body, this.blocks, this.rocks]) mesh.geometry.dispose();
    this.wall.material.dispose();
    this.blocks.dispose();
    this.rocks.dispose();
    this.body.material.dispose();
    this.blockMat.dispose();
    this.rockMat.dispose();
  }
}

/** Triangle indices for a sheet whose rows run from the front back uphill. */
function grid(rows: number, cols: number): number[] {
  const index: number[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const c = a + cols + 1;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  return index;
}
