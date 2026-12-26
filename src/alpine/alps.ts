import * as THREE from 'three';
import { loadArt, type Art } from './art';
import { Dome } from './dome';
import { GROUND, LIMITS, type CustomMap, type Piece } from './custom';
import { Field, hash, reachOf, type Kicker } from './field';
import { Forest } from './forest';
import { Ground, SHADOW_GLSL } from './ground';
import { Drift } from './drift';
import { AIR_GLSL, LIT_GLSL, makeAir, MOODS, setAir, type Mood } from './light';
import { Slide } from './slide';
import { Solids, type Solid } from './rider';
import { Buried } from './buried';
import { Feathers } from './feathers';
import { Cast, FIR_TALL, FIR_WIDE, plant, crags, strew, type Clear, type Rock, type Tree } from './scatter';
import { Banks, Flakes, Spray } from './spray';
import { byteMap, noiseTexture } from './textures';
import { Tracks } from './tracks';
import type { Light } from './types';

/** Metres east of the middle of the run at this z. */
export const along = (z: number) => (0.1 + 0.22 * Math.sin((z / 1000) * 1.35 + 0.6)) * 1000;

const VILLAGE = { x: 760, z: -2430 };
/** Where the rider stands in the menus. */
export const OVERLOOK = { x: -150, z: -1180, yaw: 0.12 };
const ROCK_WIDE = [4.2, 4.6, 3.8, 5, 1.1, 1, 0.9];
const ROCK_TALL = [4, 4.5, 3.6, 5, 1.2, 1, 1];

interface Placed {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

const next = () => new Promise<void>((r) => setTimeout(r));
const smooth = THREE.MathUtils.smoothstep;

/** The snow a piece is made of, for those that are. */
export function snowOf(p: Piece): Kicker[] {
  const { x, z, yaw, size: s } = p;
  switch (p.kind) {
    // From a side hit to something you should think about first, along the same line as the mountain's own three.
    case 'jump':
      return [{ x, z, yaw, length: 13 * s ** 0.95, width: 8 * s ** 0.5, height: 2.1 * s ** 1.12 }];
    case 'roller':
      return [{ x, z, yaw, length: 36 * s, width: 12 * s ** 0.6, height: 1.5 * s, shape: 'roller' }];
    case 'mound':
      return [{ x, z, yaw, length: 28 * s, width: 1, height: 6.5 * s, shape: 'mound' }];
    case 'bowl':
      return [{ x, z, yaw, length: 30 * s, width: 1, height: 6 * s, shape: 'bowl' }];
    case 'pipe':
      return [{ x, z, yaw, length: 96 * s, width: 20 * s ** 0.7, height: 4.4 * s ** 0.8, shape: 'pipe' }];
    default:
      return [];
  }
}

/** Circles of forest that have to go for a piece to stand there. */
function roomFor(p: Pick<Piece, 'x' | 'z' | 'yaw' | 'kind' | 'size'>): Clear[] {
  const line = (from: number, to: number, r: number, step = r) => {
    const out: Clear[] = [];
    for (let d = from; d <= to; d += step) out.push({ x: p.x - Math.sin(p.yaw) * d, z: p.z - Math.cos(p.yaw) * d, r });
    return out;
  };
  const k = snowOf(p)[0];
  switch (p.kind) {
    case 'jump':
      return line(-k!.length * 1.6, k!.length * 3.4, k!.width * 1.5 + 3);
    case 'roller':
      return line(-k!.length / 2 - 6, k!.length / 2 + 6, k!.width + 2);
    case 'pipe':
      return line(-k!.length / 2 - 8, k!.length / 2 + 8, k!.width * 1.25);
    case 'mound':
    case 'bowl':
      return line(0, 0, k!.length * 0.98, 1);
    case 'gate':
      return line(-12, 12, 8 * p.size + 3);
    case 'glade':
      return line(0, 0, 20 * p.size, 1);
    case 'cabin':
      return line(0, 0, 12, 1);
    case 'surprise':
      return line(0, 0, 7, 1);
    default:
      return line(0, 0, 3, 1);
  }
}

const PLACE_VERT = /* glsl */ `
  uniform sampler2D tShade, tCast; uniform vec4 uCast;
  float shadeAt(vec3 p){ return smoothstep(0.455, 0.545, textureLod(tShade, (p.xz + 6144.0) / 12288.0, 0.0).r); }
`;

/** The whole mountain: ground, forest, rocks, village, sky and air. Knows nothing about playing. */
export class Alps {
  readonly scene = new THREE.Scene();
  readonly field = new Field();
  readonly solids = new Solids();
  readonly air = makeAir();
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  mood: Mood = MOODS.golden;
  light: Light | null = null;
  ground!: Ground;
  forest!: Forest;
  spray!: Spray;
  tracks!: Tracks;
  dome!: Dome;
  flakes!: Flakes;
  art!: Art;
  drift!: Drift;
  slide!: Slide;
  private banks!: Banks;
  private trees: Tree[] = [];
  private rocks: Rock[] = [];
  private houses: Placed[] = [];
  private towers: Placed[] = [];
  private shadeMap!: THREE.DataTexture;
  private castMap!: THREE.DataTexture;
  private line: Float32Array = new Float32Array(0);
  private shadowU = { uShadow: { value: null as THREE.Texture | null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 } };
  private stone!: THREE.ShaderMaterial;
  readonly wood: THREE.ShaderMaterial[] = [];
  buried!: Buried;
  feathers!: Feathers;
  private rockSets: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; list: Rock[] }[] = [];
  private cabins: { near: THREE.InstancedMesh; glow: THREE.InstancedMesh; far: THREE.InstancedMesh } | null = null;
  private cars: THREE.InstancedMesh | null = null;
  private balloons: THREE.InstancedMesh | null = null;
  private last = new THREE.Vector3(1e9, 0, 0);
  private time = 0;
  /** Whether snow falls on the lens as well as the mountain. */
  falling = 0;

  constructor(private renderer: THREE.WebGLRenderer, private quality: { samples: number; treeStep: number; cast: number }) {}

  async load(progress: (share: number) => void): Promise<void> {
    const { field } = this;
    const [, art] = await Promise.all([field.load((s) => progress(s * 0.3)), loadArt((s) => progress(0.3 + s * 0.4))]);
    this.art = art;
    await next();
    this.own = this.kickers();
    field.setKickers(this.own);
    const clear: Clear[] = [{ x: OVERLOOK.x, z: OVERLOOK.z - 6, r: 46 }, ...field.kickers.flatMap((k) => [-8, 14, 42, 70].map((d) => ({ x: k.x - Math.sin(k.yaw) * d, z: k.z - Math.cos(k.yaw) * d, r: d > 30 ? 21 : 24 })))];
    this.settle();
    this.buried = new Buried(field, along, this.air['uTime'] as { value: number });
    this.buried.reset(false);
    this.scene.add(this.buried.mesh);
    clear.push(...this.buried.clear);
    for (const h of this.houses) clear.push({ x: h.x, z: h.z, r: 13 });
    // A strip cut through the forest, so the cars have somewhere to go.
    this.towers.forEach((t, i) => {
      const u = this.towers[i + 1] ?? t;
      for (let k = 0; k < 1; k += 0.1) clear.push({ x: t.x + (u.x - t.x) * k, z: t.z + (u.z - t.z) * k, r: 9.5 });
    });
    await next();
    const cliffs = crags(field, clear, along);
    clear.push(...cliffs.map((r) => ({ x: r.x, z: r.z, r: 3.6 * r.scale })));
    this.trees = plant(field, clear, this.quality.treeStep, along);
    progress(0.78);
    await next();
    this.rocks = [...cliffs, ...strew(field, clear, along)];
    this.dressOverlook();
    for (const t of this.trees) if (Math.abs(t.x) < 2000) this.stands.set(t, this.trunk(t));
    for (const r of this.rocks) this.stands.set(r, this.boulder(r));
    for (const h of this.houses) this.hut(h);
    for (const t of this.towers) this.solids.add({ x: t.x, y: t.y, z: t.z, r: 0.8, tall: 14, kind: 'wall' });
    this.feathers = new Feathers(field, this.solids, along, this.air['uTime'] as { value: number });
    this.scene.add(this.feathers.mesh);
    await next();
    const box = new Cast(field, this.quality.cast);
    this.shadeMap = byteMap(new Uint8Array(field.n * field.n).fill(255), field.n, field.n);
    this.castMap = byteMap(box.data, box.w, box.h);
    const noise = noiseTexture();
    this.tracks = new Tracks(this.renderer);
    this.ground = new Ground(field, this.air, { normal: field.normalMap(), mask: field.maskMap(), shade: this.shadeMap, cast: this.castMap, castBox: box.box, snow: art.snow, rock: art.stone, track: this.tracks.target.texture }, this.shadowU);
    this.ground.material.uniforms['uTrack']!.value = this.tracks.centre;
    progress(0.86);
    await next();
    this.forest = new Forest(this.trees, this.air, art.fir, this.quality.samples > 0);
    this.dome = new Dome(this.air, noise);
    this.spray = new Spray(900, this.air, art.puff, art.grain);
    this.flakes = new Flakes(2600, this.air);
    this.banks = new Banks(this.bankPlaces(), this.air, art.cloud);
    this.buildRocks();
    this.buildProps();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.03;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -13;
    cam.right = cam.top = 13;
    cam.near = 1;
    cam.far = 90;
    this.scene.add(this.ground.group, this.forest.group, this.dome.mesh, this.banks.mesh, this.spray.mesh, this.flakes.mesh, this.sun, this.sun.target, this.hemi);
    progress(0.95);
    await next();
  }

  /** Jumps down the main line, each a little to one side of the last. */
  private kickers(): Kicker[] {
    const out: Kicker[] = [];
    const { field } = this;
    for (let i = 0; i < 34; i++) {
      const z = 2060 - i * 126 + hash(i, 1, 601) * 16;
      if (z < -2150) break;
      const side = (i % 2 ? 1 : -1) * (9 + 26 * (hash(i, 2, 601) * 0.5 + 0.5));
      const x = along(z) + side;
      const drop = (field.base(x, z + 12) - field.base(x, z - 24)) / 36;
      if (drop < 0.14 || drop > 0.62) continue;
      // Mostly good medium jumps, every fourth a big one, and a few you should think about first.
      const size = i % 8 === 6 ? 2 : i % 4 === 2 ? 1 : 0;
      out.push({ x, z, yaw: Math.atan2(-(along(z - 60) - along(z)), 60), length: [13, 22, 29][size]!, width: [8, 10, 12][size]!, height: [2.1, 3.9, 5.4][size]! + hash(i, 3, 601) * 0.2 });
    }
    return out;
  }

  /** The village by the lake and the lift that climbs away from it. */
  private settle() {
    const { field } = this;
    for (let i = 0; i < 90 && this.houses.length < 30; i++) {
      const a = i * 2.399;
      const r = 26 + Math.sqrt(i) * 34;
      const x = VILLAGE.x + Math.cos(a) * r * 1.3;
      const z = VILLAGE.z + Math.sin(a) * r * 0.62;
      const y = field.height(x, z);
      const lean = Math.hypot(field.height(x + 5, z) - field.height(x - 5, z), field.height(x, z + 5) - field.height(x, z - 5)) / 10;
      if (y < field.lake + 4 || lean > 0.36) continue;
      this.houses.push({ x, y: y - lean * 3.2, z, yaw: Math.round(hash(i, 1, 701) * 2) * 0.7 + 2.4 + hash(i, 2, 701) * 0.25, scale: 0.9 + 0.25 * (hash(i, 3, 701) * 0.5 + 0.5) });
    }
    // Huts up on the mountain, for something warm to ride past.
    for (const [x, z] of [[along(1240) - 92, 1240], [along(250) + 96, 250], [along(-560) - 104, -560], [OVERLOOK.x + 138, OVERLOOK.z - 96]] as const) {
      this.houses.push({ x, y: field.height(x, z) - 0.7, z, yaw: Math.atan2(along(z) - x, -40), scale: 1 });
    }
    for (let i = 0; i < 27; i++) {
      const z = -2140 + i * 118;
      const x = along(z) + 148 + 30 * Math.sin(i * 0.5);
      if (z > 1000) break;
      this.towers.push({ x, y: field.height(x, z) - 0.6, z, yaw: 0, scale: 1 });
    }
    this.towers.forEach((t, i) => {
      const a = this.towers[Math.max(0, i - 1)]!;
      const b = this.towers[Math.min(this.towers.length - 1, i + 1)]!;
      t.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    });
  }

  private dressOverlook() {
    const { field } = this;
    const up = new THREE.Vector3(0, 1, 0);
    const put = (dx: number, dz: number, kind: number, scale: number, turn: number, sink: number) => {
      const x = OVERLOOK.x + dx;
      const z = OVERLOOK.z + dz;
      this.rocks.push({ x, y: field.height(x, z) - sink, z, kind, scale, turn, tilt: up.clone() });
    };
    put(-10.5, -7, 1, 0.82, 0.7, 0.9);
    put(9.5, -11, 3, 0.7, 2.3, 1.1);
    put(-4.8, -12.5, 0, 0.62, 1.9, 1.2);
    put(14, 2, 2, 0.9, 0.2, 0.9);
    const tree = (dx: number, dz: number, kind: number, scale: number) => {
      const x = OVERLOOK.x + dx;
      const z = OVERLOOK.z + dz;
      this.trees.push({ x, y: field.height(x, z) - 0.25, z, kind, scale, turn: dx, low: 1, high: 1 });
    };
    tree(23, -25, 0, 1.02);
    tree(29, -34, 1, 0.9);
    tree(35, -22, 0, 1.12);
    tree(-27, -38, 1, 0.8);
    tree(18, -33, 3, 1.3);
  }

  private bankPlaces() {
    const out: { x: number; y: number; z: number; w: number; h: number; k: number }[] = [];
    const { field } = this;
    for (let i = 0; i < 60 && out.length < 26; i++) {
      const x = hash(i, 1, 801) * 4600;
      const z = -1200 + hash(i, 2, 801) * 4200;
      if (Math.abs(x - along(z)) < 760 && z > -2400) continue;
      const y = field.base(x, z);
      if (y > 1150) continue;
      const w = 700 + 700 * (hash(i, 3, 801) * 0.5 + 0.5);
      out.push({ x, y: Math.max(y, field.lake) + w * 0.09 + 25, z, w, h: w * 0.26, k: i % 8 });
    }
    return out.length ? out : [{ x: 0, y: -900, z: 0, w: 1, h: 1, k: 0 }];
  }

  // --- What can be hit ---

  /** The solid thing behind each tree and rock the mountain came with. */
  private stands = new Map<Tree | Rock, Solid>();
  private put(s: Solid) {
    this.solids.add(s);
    return s;
  }
  private trunk = (t: Tree) => this.put({ x: t.x, y: t.y, z: t.z, r: t.kind === 3 ? 0.12 : 0.26 * t.scale, tall: FIR_TALL[t.kind]! * t.scale, kind: 'tree' });
  private boulder = (r: Rock) => this.put({ x: r.x, y: r.y, z: r.z, r: ROCK_WIDE[r.kind]! * r.scale * 0.72, tall: ROCK_TALL[r.kind]! * r.scale * 0.8, kind: 'rock' });
  private hut = (h: Placed) => this.put({ x: h.x, y: h.y, z: h.z, r: 5.4 * h.scale, tall: 7.5 * h.scale, kind: 'wall' });

  // --- Somebody's map ---

  /** The mountain's own jumps, put away while a map is up. */
  private own: Kicker[] = [];
  private added = { trees: [] as Tree[], rocks: new Set<Rock>(), houses: new Set<Placed>(), solids: new Set<Solid>() };
  map: CustomMap | null = null;
  private stage = 0;
  private castTimer = 0;

  /** Turn the mountain into somebody's map, or put it back the way it was. Shadows follow a moment later unless you wait for them. */
  build(map: CustomMap | null, wait = 320): Promise<void> {
    if (!map && !this.map) return Promise.resolve();
    this.map = map;
    const { field, added } = this;
    const pieces = map?.pieces ?? [];

    const key = (k: Kicker) => [k.x, k.z, k.yaw, k.length, k.height, k.shape].join();
    const want = map ? pieces.flatMap(snowOf) : this.own;
    const had = new Set(field.kickers.map(key));
    const has = new Set(want.map(key));
    const moved = [...field.kickers.filter((k) => !has.has(key(k))), ...want.filter((k) => !had.has(key(k)))];
    if (moved.length) {
      field.setKickers(want);
      this.ground.redo(moved.map((k) => ({ x: k.x, z: k.z, r: reachOf(k) + 4 })));
    }

    const rooms = map ? [...pieces.flatMap(roomFor), ...[0, 12, 26, 42].map((d) => ({ x: map.start.x - Math.sin(map.start.yaw) * d, z: map.start.z - Math.cos(map.start.yaw) * d, r: 12 }))] : [];
    const near = new Map<number, Clear[]>();
    const cell = (v: number) => Math.floor(v / 64);
    for (const c of rooms)
      for (let x = cell(c.x - c.r); x <= cell(c.x + c.r); x++)
        for (let z = cell(c.z - c.r); z <= cell(c.z + c.r); z++) {
          const at = near.get(x * 4096 + z);
          if (at) at.push(c);
          else near.set(x * 4096 + z, [c]);
        }
    const gone = (t: Tree | Rock) => !!near.get(cell(t.x) * 4096 + cell(t.z))?.some((c) => (c.x - t.x) ** 2 + (c.z - t.z) ** 2 < c.r * c.r);

    this.solids.drop(added.solids);
    added.solids.clear();
    this.rocks = this.rocks.filter((r) => !added.rocks.has(r));
    this.houses = this.houses.filter((h) => !added.houses.has(h));
    added.rocks.clear();
    added.houses.clear();
    added.trees = [];
    for (const [t, s] of this.stands) s.off = t.gone = gone(t);
    for (const t of this.trees) if (Math.abs(t.x) >= 2000) t.gone = false;

    const seed = (p: Piece, i: number, k: number) => hash(Math.round(p.x * 10) + i * 7, Math.round(p.z * 10), k) * 0.5 + 0.5;
    const tree = (x: number, z: number, kind: number, scale: number, turn: number) => added.trees.push({ x, y: field.height(x, z) - 0.25, z, kind, scale, turn, low: 1, high: 1 });
    const up = new THREE.Vector3(0, 1, 0);
    const lean = new THREE.Vector3();
    for (const p of pieces) {
      if (p.kind === 'fir') tree(p.x, p.z, p.size < 0.55 ? 3 : Math.floor(seed(p, 0, 951) * 3), p.size < 0.55 ? p.size * 2.2 : p.size, p.yaw);
      else if (p.kind === 'grove') {
        const n = Math.round(9 * p.size);
        for (let i = 0; i < n; i++) {
          const a = i * 2.4 + seed(p, i, 952);
          const d = Math.sqrt((i + 0.4) / n) * 13 * p.size;
          const q = seed(p, i, 953);
          tree(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, q > 0.78 ? 3 : Math.floor(q * 3.8), 0.78 + seed(p, i, 954) * 0.45, a);
        }
      } else if (p.kind === 'rock') {
        const kind = Math.floor(seed(p, 0, 955) * 4);
        field.normal(p.x, p.z, lean, 4);
        const r: Rock = { x: p.x, y: field.height(p.x, p.z) - 0.7 * p.size, z: p.z, kind, scale: p.size, turn: p.yaw, tilt: lean.clone().lerp(up, 0.45).normalize() };
        this.rockAt(r);
        added.rocks.add(r);
        this.rocks.push(r);
        added.solids.add(this.boulder(r));
      } else if (p.kind === 'cabin') {
        const h: Placed = { x: p.x, y: Math.min(field.height(p.x, p.z), field.height(p.x + 3, p.z), field.height(p.x - 3, p.z), field.height(p.x, p.z + 3), field.height(p.x, p.z - 3)) - 0.3, z: p.z, yaw: p.yaw, scale: p.size };
        added.houses.add(h);
        this.houses.push(h);
        added.solids.add(this.hut(h));
      }
    }
    for (const t of added.trees) added.solids.add(this.trunk(t));
    this.rockSets.forEach((s, k) => (s.list = this.rocks.filter((r) => r.kind === k)));
    for (const t of added.trees) this.lightTree(t);
    this.forest.replant(added.trees);
    this.buried.use(field, map ? pieces.filter((p) => p.kind === 'surprise') : null);
    this.last.set(1e9, 0, 0);

    // Working out where every shadow falls takes a while. While somebody is still moving things about, let them.
    const now = ++this.stage;
    window.clearTimeout(this.castTimer);
    this.overtaken?.();
    return new Promise((done) => {
      this.overtaken = done;
      this.castTimer = window.setTimeout(() => void (now === this.stage ? this.castAll() : Promise.resolve()).then(done), wait);
    });
  }

  /** Lets go of whoever waits for shadows that nobody will see any more. */
  private overtaken: (() => void) | null = null;

  /** Where a hill falls away to, as a heading: the way anything placed here should face. */
  fall(x: number, z: number): number {
    const d = 16;
    const { field } = this;
    const gx = field.base(x + d, z) - field.base(x - d, z);
    const gz = field.base(x, z + d) - field.base(x, z - d);
    return Math.hypot(gx, gz) < 0.6 ? 0 : Math.atan2(gx, gz);
  }

  /** Somewhere you may build: on the riding side of the mountain, and not in the lake. */
  solidGround(x: number, z: number) {
    return x > GROUND.x0 && x < GROUND.x1 && z > GROUND.z0 && z < GROUND.z1 && this.field.base(x, z) > this.field.lake + 3;
  }

  private rockAt(r: Rock) {
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, r.tilt).multiply(new THREE.Quaternion().setFromAxisAngle(up, r.turn));
    (r as Rock & { m: THREE.Matrix4 }).m = new THREE.Matrix4().compose(new THREE.Vector3(r.x, r.y, r.z), q, new THREE.Vector3().setScalar(r.scale));
  }

  private buildRocks() {
    const { art } = this;
    this.drift = new Drift(this.field, this.air, this.shadowU, art.snow, this.shadeMap);
    this.slide = new Slide(this.field, this.air, art.puff, art.grain);
    this.scene.add(this.drift.mesh, this.slide.mesh);
    this.stone = new THREE.ShaderMaterial({
      uniforms: { ...this.air, ...this.shadowU, tShade: { value: this.shadeMap }, tCast: { value: this.castMap }, uCast: { value: new THREE.Vector4() }, tRock: { value: art.stone }, tSnow: { value: art.snow }, tShape: { value: art.rockNormal } },
      vertexShader: /* glsl */ `
        ${PLACE_VERT}
        attribute vec3 color;
        varying vec3 vP, vN; varying vec2 vUv; varying float vS, vH;
        void main(){
          vec4 w = instanceMatrix * vec4(position, 1.0);
          vP = w.xyz; vN = mat3(instanceMatrix) * normal; vUv = uv;
          vS = shadeAt(vP + vec3(0.0, 1.0, 0.0)); vH = position.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vP, vN; varying vec2 vUv; varying float vS, vH;
        uniform sampler2D tRock, tSnow, tShape;
        ${AIR_GLSL}
        ${LIT_GLSL}
        ${SHADOW_GLSL}
        vec4 tri(vec3 p, vec3 w, float s){ return texture2D(tRock, p.zy * s) * w.x + texture2D(tRock, p.xz * s) * w.y + texture2D(tRock, p.xy * s) * w.z; }
        void main(){
          float d = distance(vP, cameraPosition);
          vec3 g = normalize(vN);
          vec4 shape = texture2D(tShape, vUv);
          vec3 dx = dFdx(vP), dy = dFdy(vP); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
          vec3 T = normalize(dx * uy.y - dy * ux.y + 1e-6), B = normalize(cross(g, T));
          vec3 k = shape.xyz * 2.0 - 1.0;
          vec3 n = normalize(g + (T * k.x + B * k.y) * 0.9);
          vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
          vec4 a = tri(vP, w, 0.17), b = tri(vP, w, 0.041);
          vec2 r = (a.rg - 0.5) * 1.5;
          n = normalize(n + (w.x > w.z ? vec3(0.0, r.y, r.x) : vec3(r.x, r.y, 0.0)) * (1.0 - w.y));
          float ao = mix(0.45, 1.0, shape.a) * (0.72 + a.b * 0.4);
          vec3 v = normalize(cameraPosition - vP);
          float sun = vS * (d < 40.0 ? riderShade(vP + g * 0.06) : 1.0);
          vec3 stone = mix(vec3(0.135, 0.133, 0.145), vec3(0.33, 0.30, 0.285), b.a * 0.6 + a.a * 0.4) * (0.42 + a.a * 0.95) * 1.15;
          vec3 c = stone * (uSunCol * max(dot(n, uSun), 0.0) * sun * mix(ao, 1.0, 0.4) + ambientOn(n, ao));
          float glaze = pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.08;
          c += uSunCol * glaze * sun * max(dot(-v, uSun), 0.0);
          // Snow lies on whatever faces up, and drifts against the foot.
          float lies = smoothstep(0.50, 0.66, n.y * 0.62 + g.y * 0.38 + (a.b - 0.5) * 0.30 + (b.b - 0.5) * 0.18 + smoothstep(0.9, 0.0, vH) * 0.35);
          vec4 s = texture2D(tSnow, vP.xz * 0.33);
          vec3 sn = normalize(g * 0.75 + vec3((s.r - 0.5) * 0.5, 0.45, (s.g - 0.5) * 0.5));
          c = mix(c, vec3(0.90, 0.925, 0.965) * snowLight(sn, v, sun, mix(0.75, 1.0, shape.a), 0.0), lies);
          gl_FragColor = vec4(air(c, vP), 1.0);
        }`,
    });
    this.stone.side = THREE.DoubleSide;
    for (let k = 0; k < 7; k++) {
      const list = this.rocks.filter((r) => r.kind === k);
      const make = (geo: THREE.BufferGeometry) => {
        const mesh = new THREE.InstancedMesh(geo, this.stone, list.length + LIMITS.pieces);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.renderOrder = -1050;
        this.scene.add(mesh);
        return mesh;
      };
      for (const r of list) this.rockAt(r);
      this.rockSets.push({ near: make(this.art.rocks[k]!), far: make(this.art.rocksFar[k]!), list });
    }
  }

  /** Painted, lit pieces: huts, lift, flags. `glow` makes a lamp of it. */
  material(glow = 0, flutter = 0): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.air, ...this.shadowU, tShade: { value: this.shadeMap }, tCast: { value: this.castMap }, uCast: { value: new THREE.Vector4() }, tMap: { value: this.art.props }, uGlowing: { value: glow }, uFlutter: { value: flutter }, uTint: { value: new THREE.Color(1, 1, 1) } },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        ${PLACE_VERT}
        attribute vec3 color; uniform float uTime, uFlutter;
        varying vec3 vP, vN, vC; varying vec2 vUv; varying float vS;
        void main(){
          vec3 p = position;
          p.z += sin(uTime * 5.0 + position.y * 2.2 + position.x * 3.0) * uFlutter * position.x * 0.12;
          #ifdef USE_INSTANCING
          mat4 mm = modelMatrix * instanceMatrix;
          #else
          mat4 mm = modelMatrix;
          #endif
          vec4 w = mm * vec4(p, 1.0);
          vP = w.xyz; vN = mat3(mm) * normal; vC = color; vUv = uv;
          vS = shadeAt(vP);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vP, vN, vC; varying vec2 vUv; varying float vS;
        uniform sampler2D tMap; uniform float uGlowing; uniform vec3 uTint;
        ${AIR_GLSL}
        ${LIT_GLSL}
        ${SHADOW_GLSL}
        void main(){
          vec4 t = texture2D(tMap, vUv);
          vec3 albedo = t.rgb * vC * uTint;
          vec3 v = normalize(cameraPosition - vP);
          vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
          float sun = vS * (distance(vP, cameraPosition) < 40.0 ? riderShade(vP + n * 0.06) : 1.0);
          float white = smoothstep(0.62, 0.8, min(albedo.r, min(albedo.g, albedo.b)));
          vec3 c = albedo * (uSunCol * max(dot(n, uSun), 0.0) * sun + ambientOn(n, 0.95));
          c = mix(c, albedo * snowLight(n, v, sun, 1.0, 0.0), white);
          vec3 h = normalize(v + uSun);
          float shine = 1.0 - t.a;
          c += uSunCol * sun * shine * shine * pow(max(dot(n, h), 0.0), mix(12.0, 90.0, shine)) * 0.5 * (1.0 - white);
          c = mix(c, vec3(6.0, 2.7, 0.8) * (0.55 + 0.45 * t.r), uGlowing);
          gl_FragColor = vec4(air(c, vP), 1.0);
        }`,
    });
    this.wood.push(mat);
    return mat;
  }

  private buildProps() {
    const p = this.art.prop;
    const wall = this.material();
    const lamp = this.material(1);
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.frustumCulled = false;
      mesh.renderOrder = -1040;
      this.scene.add(mesh);
      return mesh;
    };
    const n = this.houses.length + LIMITS.pieces;
    this.cabins = { near: make(p['cabin']!, wall, n), glow: make(p['cabin_glow']!, lamp, n), far: make(p['cabin_far']!, wall, n) };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const set = (mesh: THREE.InstancedMesh, i: number, at: Placed) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(at.x, at.y, at.z), q.setFromAxisAngle(up, at.yaw), new THREE.Vector3().setScalar(at.scale)));
    const towers = make(p['lift_tower']!, wall, this.towers.length);
    this.towers.forEach((t, i) => set(towers, i, t));
    this.cars = make(p['gondola']!, wall, 22);
    this.cars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.balloons = make(p['balloon']!, wall, 2);
    // Two cables, sagging a little between the towers.
    const pts: number[] = [];
    const idx: number[] = [];
    for (const side of [-1, 1])
      for (let i = 0; i < this.towers.length - 1; i++) {
        const a = this.cable(i, side);
        const b = this.cable(i + 1, side);
        for (let k = 0; k < 6; k++) {
          const at = (t: number) => a.clone().lerp(b, t).setY(THREE.MathUtils.lerp(a.y, b.y, t) - Math.sin(Math.PI * t) * 2.4);
          const u = at(k / 6);
          const w = at((k + 1) / 6);
          const o = pts.length / 3;
          pts.push(u.x, u.y - 0.05, u.z, u.x, u.y + 0.05, u.z, w.x, w.y - 0.05, w.z, w.x, w.y + 0.05, w.z);
          idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
        }
      }
    const rope = new THREE.BufferGeometry();
    rope.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    rope.setAttribute('normal', new THREE.Float32BufferAttribute(pts.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    rope.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pts.length / 3) * 2).fill(0), 2));
    rope.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pts.length).fill(0.06), 3));
    rope.setIndex(idx);
    const cable = new THREE.Mesh(rope, wall);
    cable.frustumCulled = false;
    this.scene.add(cable);
  }

  private cable(i: number, side: number): THREE.Vector3 {
    const t = this.towers[i]!;
    return new THREE.Vector3(t.x + Math.cos(t.yaw) * side * 2.6, t.y + 12.3, t.z - Math.sin(t.yaw) * side * 2.6);
  }

  /** Move the sun, or change the weather. Works out every shadow on the mountain again. */
  async setLight(light: Light) {
    if (this.light === light) return;
    this.light = light;
    const mood = (this.mood = MOODS[light]);
    setAir(this.air, mood);
    this.dome.set(mood);
    this.falling = mood.snowfall;
    const { field } = this;
    this.line = field.shade(mood.sun);
    const bytes = this.shadeMap.image.data as unknown as Uint8Array;
    const { h } = field;
    for (let i = 0; i < bytes.length; i++) {
      const v = ((h[i]! - this.line[i]!) / 32 + 0.5) * 255;
      bytes[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    this.shadeMap.needsUpdate = true;
    await next();
    (this.castMap.image.data as unknown as Uint8Array).fill(255);
    this.castMap.needsUpdate = true;
    await this.castAll();
    this.sun.color.copy(mood.sunColor);
    this.hemi.color.copy(mood.ambient);
    this.hemi.groundColor.copy(mood.bounce).multiplyScalar(1.5);
    this.last.set(1e9, 0, 0);
    this.lit = -1;
  }

  private casting = 0;

  /** The shadow of every tree, rock and roof, a few milliseconds at a time. A newer call takes over from an older one. */
  private async castAll() {
    const turn = ++this.casting;
    const { field, mood } = this;
    // Under cloud nothing has an edge, only a softness at its foot.
    const flat = mood.cloud > 0.9;
    const sun = flat ? new THREE.Vector3(0.05, 1, 0.05).normalize() : mood.sun;
    const box = new Cast(field, this.quality.cast);
    let from = performance.now();
    let n = 0;
    for (const t of [...this.trees, ...this.added.trees]) {
      if (t.gone) continue;
      if (t.x < box.box.x || t.x > box.box.x + box.box.z || t.z < box.box.y || t.z > box.box.y + box.box.w) continue;
      box.add(t.x, t.y, t.z, FIR_TALL[t.kind]! * t.scale, FIR_WIDE[t.kind]! * t.scale, sun, true, flat ? 0.4 : 0.86);
      if (++n % 100 || performance.now() - from < 9) continue;
      await next();
      if (turn !== this.casting) return;
      from = performance.now();
    }
    for (const r of this.rocks) if (!r.gone) box.add(r.x, r.y, r.z, ROCK_TALL[r.kind]! * r.scale, ROCK_WIDE[r.kind]! * r.scale * 0.8, sun, false, 0.9);
    for (const b of this.houses) box.add(b.x, b.y, b.z, 6.4 * b.scale, 4.8 * b.scale, sun, false, 0.9);
    for (const t of this.towers) box.add(t.x, t.y, t.z, 13, 0.7, sun, false, 0.7);
    (this.castMap.image.data as unknown as Uint8Array).set(box.data);
    this.castMap.needsUpdate = true;
    this.castData = box;
    for (const t of this.trees) this.lightTree(t);
    for (const t of this.added.trees) this.lightTree(t);
    this.forest.relight();
  }

  private lightTree(t: Tree) {
    const { sun, cloud } = this.mood;
    const tall = FIR_TALL[t.kind]! * t.scale;
    const line = this.field.read(this.line, t.x, t.z);
    const other = cloud > 0.9 ? 1 : 0.35 + 0.65 * this.castAt(t.x + sun.x * 5, t.z + sun.z * 5);
    t.low = smooth(t.y + 1 - line, -2, 3) * other;
    t.high = smooth(t.y + tall - line, -2, 3) * (0.5 + 0.5 * other);
  }

  private castData: Cast | null = null;
  private castAt(x: number, z: number): number {
    const c = this.castData;
    if (!c) return 1;
    const u = Math.floor(((x - c.box.x) / c.box.z) * c.w);
    const v = Math.floor(((z - c.box.y) / c.box.w) * c.h);
    return u < 0 || v < 0 || u >= c.w || v >= c.h ? 1 : c.data[v * c.w + u]! / 255;
  }

  private lit = -1;

  /** How much sun falls on this spot, 0..1. */
  sunAt(p: THREE.Vector3): number {
    const line = this.field.read(this.line, p.x, p.z);
    return THREE.MathUtils.smoothstep(p.y + 1 - line, -1.5, 1.5) * this.castAt(p.x, p.z);
  }

  /** `focus` is the rider: shadows, tracks and light follow them. */
  update(dt: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, budget: number, height: number) {
    this.time += dt;
    this.air.uTime.value = this.time % 3600;
    this.ground.update(camera, budget);
    this.forest.update(camera, focus);
    this.dome.update(camera);
    this.flakes.update(dt, this.falling, height, camera.fov);
    (this.spray.material.uniforms['uRider']!.value as THREE.Vector3).set(focus.x, focus.y + 0.9, focus.z);
    this.spray.update(dt);
    this.slide.update(dt);
    this.drift.update(dt);
    this.tracks.update(focus.x, focus.z);

    const want = this.sunAt(focus);
    this.lit = this.lit < 0 ? want : this.lit + (want - this.lit) * (1 - Math.exp(-7 * dt));
    this.sun.intensity = Math.PI * this.lit;
    this.hemi.intensity = Math.PI * 0.95;
    this.spray.material.uniforms['uSunny']!.value = 0.12 + 0.88 * this.lit;
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.mood.sun, 45);
    this.sun.target.updateMatrixWorld();

    if (this.last.distanceToSquared(camera.position) > 25) this.sort(camera.position);
    this.moveCars();
  }

  /** After the shadow map is drawn: hand it to the ground. */
  shareShadow() {
    const map = this.sun.shadow.map;
    this.shadowU.uShadow.value = map ? map.texture : null;
    // The same matrix object, so the ground reads this frame's shadow and not the last one's.
    this.shadowU.uShadowMat.value = this.sun.shadow.matrix;
    this.shadowU.uShadowOn.value = map && this.lit > 0.03 ? 1 : 0;
  }

  private sort(p: THREE.Vector3) {
    this.last.copy(p);
    for (const s of this.rockSets) {
      s.near.count = s.far.count = 0;
      for (const r of s.list) {
        if (r.gone) continue;
        const d = Math.hypot(r.x - p.x, r.z - p.z);
        const reach = r.kind > 3 ? 260 : 1100;
        if (d > reach) continue;
        const mesh = d < 90 ? s.near : s.far;
        mesh.setMatrixAt(mesh.count++, (r as Rock & { m: THREE.Matrix4 }).m);
      }
      for (const m of [s.near, s.far]) {
        m.visible = m.count > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
    const c = this.cabins!;
    c.near.count = c.far.count = c.glow.count = 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const h of this.houses) {
      const d = Math.hypot(h.x - p.x, h.z - p.z);
      if (d > 4200) continue;
      m.compose(new THREE.Vector3(h.x, h.y, h.z), q.setFromAxisAngle(up, h.yaw), new THREE.Vector3().setScalar(h.scale));
      if (d < 240) c.near.setMatrixAt(c.near.count++, m);
      else c.far.setMatrixAt(c.far.count++, m);
      c.glow.setMatrixAt(c.glow.count++, m);
    }
    for (const i of [c.near, c.far, c.glow]) {
      i.visible = i.count > 0;
      i.instanceMatrix.needsUpdate = true;
    }
  }

  private moveCars() {
    const cars = this.cars!;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const spans = this.towers.length - 1;
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const s = (((i / 22 + this.time * 0.0022 * side) % 1) + 1) % 1;
      const f = s * spans;
      const k = Math.min(spans - 1, Math.floor(f));
      const t = f - k;
      const a = this.cable(k, side);
      const b = this.cable(k + 1, side);
      const at = a.lerp(b, t);
      at.y -= Math.sin(Math.PI * t) * 2.4;
      cars.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, this.towers[k]!.yaw), one));
    }
    cars.instanceMatrix.needsUpdate = true;
    const drift = this.time * 1.2;
    const b = this.balloons!;
    b.setMatrixAt(0, m.compose(new THREE.Vector3(-520 + (drift % 900), 1215 + Math.sin(this.time * 0.1) * 5, -1750), q.identity(), one));
    b.setMatrixAt(1, m.compose(new THREE.Vector3(620 - (drift % 700), 1420 + Math.sin(this.time * 0.13 + 2) * 6, -640), q.setFromAxisAngle(up, 1), one));
    b.instanceMatrix.needsUpdate = true;
  }

  get counts() {
    return { chunks: this.ground.drawn, trees: this.trees.length, treesDrawn: this.forest.drawn };
  }

  dispose() {
    this.ground.dispose();
    this.forest.dispose();
    this.dome.dispose();
    this.spray.dispose();
    this.flakes.dispose();
    this.banks.dispose();
    this.tracks.dispose();
    this.drift.dispose();
    this.slide.dispose();
    this.stone.dispose();
    for (const m of this.wood) m.dispose();
    this.shadeMap.dispose();
    this.castMap.dispose();
  }
}
