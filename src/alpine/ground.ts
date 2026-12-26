import * as THREE from 'three';
import { AIR_GLSL, LIT_GLSL, type Air } from './light';
import { FINEST, type Field } from './field';

const SEG = 32;
const WIDE = SEG + 3; // the grid, plus a skirt all round
const TOP = 12288;
const LEAF = SEG * FINEST;
const DEPTH = Math.log2(TOP / LEAF);

interface Chunk {
  mesh: THREE.Mesh;
  data: Float32Array;
  attr: THREE.BufferAttribute;
}

interface Node {
  x: number;
  z: number;
  size: number;
  level: number;
  low: number;
  high: number;
  chunk: Chunk | null;
  kids: Node[] | null;
  used: number;
  asked: number;
}

export interface GroundMaps {
  normal: THREE.Texture;
  mask: THREE.Texture;
  /** How far each spot stands above the shade of the mountains: 0.5 is the shadow line. */
  shade: THREE.Texture;
  /** Shade of single trees, rocks and roofs over the area you ride. */
  cast: THREE.Texture;
  castBox: THREE.Vector4;
  snow: THREE.Texture;
  rock: THREE.Texture;
  track: THREE.Texture;
}

/** The rider's own shadow map, shared by everything that wants to receive it. */
export const SHADOW_GLSL = /* glsl */ `
uniform sampler2D uShadow; uniform mat4 uShadowMat; uniform float uShadowOn;
float unpackD(vec4 v){ return dot(v, vec4(255.0/256.0, 255.0/(256.0*256.0), 255.0/(256.0*256.0*256.0), 1.0/(256.0*256.0*256.0))); }
float riderShade(vec3 wp){
  if (uShadowOn < 0.5) return 1.0;
  vec4 s = uShadowMat * vec4(wp, 1.0);
  vec3 p = s.xyz / s.w;
  if (p.x < 0.01 || p.y < 0.01 || p.x > 0.99 || p.y > 0.99 || p.z > 1.0) return 1.0;
  float z = p.z - 0.0012;
  float t = 1.1 / 1024.0;
  float a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) * 6.283;
  vec2 u = vec2(cos(a), sin(a)) * t;
  float r = step(z, unpackD(texture2D(uShadow, p.xy + u))) + step(z, unpackD(texture2D(uShadow, p.xy - u)))
          + step(z, unpackD(texture2D(uShadow, p.xy + vec2(-u.y, u.x)))) + step(z, unpackD(texture2D(uShadow, p.xy + vec2(u.y, -u.x))));
  return r * 0.25;
}
`;

export class Ground {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  private root: Node;
  private index: THREE.BufferAttribute;
  private grid: THREE.BufferAttribute;
  private spare: Chunk[] = [];
  private shown: Chunk[] = [];
  private asks: Node[] = [];
  private frame = 0;
  private live = 0;
  private frustum = new THREE.Frustum();
  private box = new THREE.Box3();
  private matrix = new THREE.Matrix4();
  /** How far out each size of chunk is used, in its own widths. Higher is finer. */
  detail = 1.7;
  drawn = 0;
  /** Chunks still waiting to be built. */
  waiting = 0;

  constructor(private field: Field, air: Air, maps: GroundMaps, shadow: Record<string, THREE.IUniform>) {
    const xz = new Float32Array(WIDE * WIDE * 2);
    const clampEdge = (i: number) => Math.min(SEG, Math.max(0, i - 1)) / SEG;
    for (let j = 0; j < WIDE; j++) for (let i = 0; i < WIDE; i++) xz.set([clampEdge(i), clampEdge(j)], (j * WIDE + i) * 2);
    this.grid = new THREE.BufferAttribute(xz, 2);
    const idx: number[] = [];
    for (let j = 0; j < WIDE - 1; j++)
      for (let i = 0; i < WIDE - 1; i++) {
        const a = j * WIDE + i;
        const b = a + 1;
        const c = a + WIDE;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    this.index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    this.root = this.node(-TOP / 2, -TOP / 2, TOP, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...air,
        ...shadow,
        tNormal: { value: maps.normal },
        tMask: { value: maps.mask },
        tShade: { value: maps.shade },
        tCast: { value: maps.cast },
        uCast: { value: maps.castBox },
        tSnow: { value: maps.snow },
        tRock: { value: maps.rock },
        tTrack: { value: maps.track },
        uTrack: { value: new THREE.Vector3(0, 0, 0) },
        uLake: { value: field.lake },
        uReach: { value: this.detail },
        uTrees: { value: 2200 },
      },
      defines: { FINE: 1 },
      vertexShader: /* glsl */ `
        attribute vec2 grid; attribute vec4 data;
        uniform float uReach;
        varying vec3 vP; varying vec2 vN; varying float vD;
        void main(){
          float size = modelMatrix[0][0];
          vec3 p = vec3(modelMatrix[3][0] + grid.x * size, data.x, modelMatrix[3][2] + grid.y * size);
          vD = distance(cameraPosition, p);
          // Settle onto the coarser shape before it takes over, so nothing ever jumps.
          float m = smoothstep(1.45, 1.92, vD / (size * uReach));
          p.y = mix(p.y, data.y, m);
          vP = p; vN = data.zw;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vP; varying vec2 vN; varying float vD;
        uniform sampler2D tNormal, tMask, tShade, tCast, tSnow, tRock, tTrack;
        uniform vec4 uCast; uniform vec3 uTrack; uniform float uLake, uTrees;
        ${AIR_GLSL}
        ${LIT_GLSL}
        ${SHADOW_GLSL}
        // How fine it is across the face, and down it: ribs and gullies run downhill.
        vec4 rockTex(vec3 p, vec3 w, vec2 s){
          // The two flattest projections are enough, and a third cheaper than three.
          vec4 a = w.x > w.z ? texture2D(tRock, p.zy * s) : texture2D(tRock, p.xy * s);
          return w.y > 0.55 ? mix(a, texture2D(tRock, p.xz * s.x), smoothstep(0.55, 0.9, w.y)) : a;
        }
        void main(){
          vec2 uv = (vP.xz + ${(TOP / 2).toFixed(1)}) / ${TOP.toFixed(1)};
          vec2 fn = texture2D(tNormal, uv).rg;
          vec2 nn = mix(vN, fn, smoothstep(90.0, 520.0, vD));
          vec3 g = vec3(nn.x, sqrt(max(0.02, 1.0 - dot(nn, nn))), nn.y);
          vec3 mask = texture2D(tMask, uv).rgb;
          vec3 v = normalize(cameraPosition - vP);
          float close = 1.0 - smoothstep(20.0, 150.0, vD);

          // --- Snow: soft drifts, then wind crust, then grain.
          vec4 s2 = texture2D(tSnow, vP.xz * 0.071 + 0.37);
          vec4 s3 = texture2D(tSnow, vec2(vP.x * 0.8 - vP.z * 0.6, vP.x * 0.6 + vP.z * 0.8) * vec2(0.0125, 0.036));
          float midway = 1.0 - smoothstep(60.0, 340.0, vD);
          vec2 bump = (s2.rg - 0.5) * 0.5 * midway + (s3.rg - 0.5) * 0.85;
          float grain = 0.0;
          #ifdef FINE
          if (close > 0.0) {
            vec4 s1 = texture2D(tSnow, vP.xz * 0.41);
            bump += (s1.rg - 0.5) * 0.34 * close;
            // Loose crystals right under the skis.
            float under = 1.0 - smoothstep(3.0, 22.0, vD);
            if (under > 0.0) bump += (texture2D(tSnow, vec2(vP.x * 0.77 + vP.z * 0.64, vP.z * 0.77 - vP.x * 0.64) * 1.9).rg - 0.5) * 0.42 * under;
            float twinkle = s1.a * texture2D(tSnow, vP.xz * 1.17 + v.xz * 0.42).a;
            grain = twinkle * 4.2 * (1.0 - smoothstep(6.0, 70.0, vD));
          }
          #endif
          float flatLake = 1.0 - smoothstep(uLake + 0.6, uLake + 4.0, vP.y);
          bump *= 1.0 - flatLake * 0.65;

          // --- Tracks cut by the skis.
          float cut = 0.0;
          #ifdef TRACKS
          vec2 tr = (vP.xz - uTrack.xy) / uTrack.z;
          float inside = 1.0 - smoothstep(0.42, 0.49, max(abs(tr.x), abs(tr.y)));
          if (inside > 0.0) {
            vec2 tu = vP.xz / uTrack.z;
            float e = 1.5 / 2048.0;
            float t0 = texture2D(tTrack, tu).r;
            float tx = texture2D(tTrack, tu + vec2(e, 0.0)).r;
            float tz = texture2D(tTrack, tu + vec2(0.0, e)).r;
            bump += vec2(tx - t0, tz - t0) * 2.6 * inside;
            cut = t0 * inside;
          }
          #endif
          vec3 n = normalize(vec3(g.x + bump.x * g.y, g.y, g.z + bump.y * g.y));

          // --- Sun: past the ridges, past the trees, past the rider.
          float sun = smoothstep(0.455, 0.545, texture2D(tShade, uv).r);
          vec2 cu = (vP.xz - uCast.xy) / uCast.zw;
          if (cu.x > 0.0 && cu.y > 0.0 && cu.x < 1.0 && cu.y < 1.0) sun *= texture2D(tCast, cu).r;
          if (vD < 60.0) sun *= riderShade(vP + g * 0.05);

          float sky = mix(0.42, 1.0, mask.r) * (1.0 - cut * 0.42);
          vec3 snow = vec3(0.84, 0.90, 1.0) * snowLight(n, v, sun, sky, grain);
          snow *= 1.0 - flatLake * 0.10;

          // --- Rock: only where it is steep enough to shed its snow.
          vec3 col = snow;
          if (mask.g > 0.02) {
            vec3 w = abs(g);
            // Each grain of rock is only worth reading while it is big enough to see. Beyond that it repeats, and shows it.
            float fine = 1.0 - smoothstep(90.0, 420.0, vD);
            float mid = 1.0 - smoothstep(2200.0, 6500.0, vD);
            vec4 r3 = rockTex(vP, w, vec2(0.0058, 0.0019));
            vec4 r2 = mid > 0.0 ? mix(vec4(0.5), rockTex(vP, w, vec2(0.0212, 0.0092)), mid) : vec4(0.5);
            vec4 r1 = fine > 0.0 ? rockTex(vP, w, vec2(0.121)) : vec4(0.5);
            // Steep faces and proud ribs are bare. Snow keeps to the ledges and the gullies.
            float steep = 1.0 - g.y;
            float bare = mask.g * 0.62 + (steep - 0.33) * 1.5 + (r3.b - 0.5) * 0.44 + (r2.b - 0.5) * 0.95 + (r1.b - 0.5) * 0.5 * fine;
            bare = smoothstep(0.33, 0.47, bare) * smoothstep(0.02, 0.16, mask.g);
            if (bare > 0.004) {
              vec2 rb = (r3.rg - 0.5) * 0.9 + (r2.rg - 0.5) * 1.15 + (r1.rg - 0.5) * 1.1 * fine;
              vec3 rn = normalize(g + (w.x > w.z ? vec3(0.0, rb.y, rb.x) : vec3(rb.x, rb.y, 0.0)));
              float tone = (0.45 + r2.a * 0.62) * (0.55 + r3.a * 0.9) * mix(1.0, 0.45 + r1.a * 1.15, fine);
              vec3 stone = mix(vec3(0.145, 0.15, 0.172), vec3(0.285, 0.265, 0.26), clamp(r2.a * 0.6 + r3.a * 0.7 - 0.1, 0.0, 1.0)) * tone * 1.35;
              float l = max(dot(rn, uSun), 0.0);
              vec3 lit = stone * (uSunCol * l * sun + ambientOn(rn, sky * (0.45 + r2.b * 0.75)));
              col = mix(snow, lit, bare);
            }
          }

          // --- Forest too far away to stand as trees.
          float wood = mask.b * smoothstep(uTrees * 0.72, uTrees, vD);
          if (wood > 0.01) {
            float clump = texture2D(tRock, vP.xz * 0.021).b * 0.6 + texture2D(tSnow, vP.xz * 0.063).b * 0.4;
            float cover = smoothstep(0.62 - wood * 0.55, 0.78 - wood * 0.45, clump + 0.12);
            vec3 pine = vec3(0.055, 0.085, 0.085) + vec3(0.32, 0.35, 0.40) * smoothstep(0.55, 0.9, clump) * 0.5;
            vec3 pl = pine * (uSunCol * sun * (0.18 + 0.5 * max(dot(g, uSun), 0.0)) + ambientOn(vec3(0.0, 1.0, 0.0), sky));
            col = mix(col, pl, cover * 0.9);
          }
          col *= 1.0 - mask.b * 0.16 * (1.0 - mask.g);
          gl_FragColor = vec4(air(col, vP), 1.0);
        }`,
    });
  }

  private node(x: number, z: number, size: number, level: number): Node {
    // Rough height range from the grid, enough to cull and measure with.
    const f = this.field;
    let low = Infinity;
    let high = -Infinity;
    const from = (v: number) => Math.min(f.n - 1, Math.max(0, Math.floor((v + f.half) / f.cell)));
    const x0 = from(x);
    const x1 = from(x + size);
    const z0 = from(z);
    const z1 = from(z + size);
    const step = Math.max(1, (x1 - x0) >> 5);
    for (let r = z0; r <= z1; r += step)
      for (let c = x0; c <= x1; c += step) {
        const y = f.h[r * f.n + c]!;
        if (y < low) low = y;
        if (y > high) high = y;
      }
    const pad = 4 + step * 6;
    return { x, z, size, level, low: low - pad, high: high + pad, chunk: null, kids: null, used: 0, asked: 0 };
  }

  private away(n: Node, p: THREE.Vector3): number {
    const dx = Math.max(n.x - p.x, 0, p.x - n.x - n.size);
    const dz = Math.max(n.z - p.z, 0, p.z - n.z - n.size);
    const dy = Math.max(n.low - p.y, 0, p.y - n.high);
    return Math.hypot(dx, dy, dz);
  }

  /** Choose what to draw from here, and build what is missing for at most `budget` milliseconds. */
  update(camera: THREE.PerspectiveCamera, budget: number) {
    this.frame++;
    for (const c of this.shown) c.mesh.visible = false;
    this.shown.length = 0;
    this.asks.length = 0;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    this.material.uniforms['uReach']!.value = this.detail;
    if (!this.root.chunk) this.build(this.root);
    this.pick(this.root, camera.position);
    this.drawn = this.shown.length;
    if (this.stale.size) this.mend(performance.now() + budget);
    this.waiting = this.asks.length + this.stale.size;
    if (!this.asks.length) return;
    this.asks.sort((a, b) => a.asked - b.asked);
    const start = performance.now();
    for (const n of this.asks) {
      this.build(n);
      if (performance.now() - start > budget) break;
    }
    if (this.live > 900) this.forget(this.root);
  }

  private stale = new Set<Node>();

  /** The snow has changed shape here. The tiles that show it are built again over the next few frames. */
  redo(areas: { x: number; z: number; r: number }[]) {
    const visit = (n: Node) => {
      if (!areas.some((a) => a.x + a.r > n.x && a.x - a.r < n.x + n.size && a.z + a.r > n.z && a.z - a.r < n.z + n.size)) return;
      if (n.chunk) this.stale.add(n);
      n.kids?.forEach(visit);
    };
    visit(this.root);
  }

  private mend(end: number) {
    // Smallest first: those are the ones under your nose.
    const list = [...this.stale].sort((a, b) => a.size - b.size);
    for (const n of list) {
      this.stale.delete(n);
      if (n.chunk) this.build(n);
      if (performance.now() > end) break;
    }
  }

  /** Build everything in view at once, however long that takes (a second at most). */
  finish(camera: THREE.PerspectiveCamera) {
    const end = performance.now() + 1000;
    do this.update(camera, 60);
    while (this.waiting > 0 && performance.now() < end);
  }

  private pick(n: Node, p: THREE.Vector3) {
    n.used = this.frame;
    const d = this.away(n, p);
    if (n.level < DEPTH && d < n.size * this.detail) {
      if (!n.kids) {
        const s = n.size / 2;
        n.kids = [this.node(n.x, n.z, s, n.level + 1), this.node(n.x + s, n.z, s, n.level + 1), this.node(n.x, n.z + s, s, n.level + 1), this.node(n.x + s, n.z + s, s, n.level + 1)];
      }
      let ready = true;
      for (const k of n.kids) {
        k.used = this.frame;
        if (k.chunk) continue;
        ready = false;
        k.asked = this.away(k, p) / k.size + k.level * 0.02;
        this.asks.push(k);
      }
      if (ready) {
        for (const k of n.kids) this.pick(k, p);
        return;
      }
    }
    this.box.min.set(n.x, n.low - n.size * 0.05, n.z);
    this.box.max.set(n.x + n.size, n.high, n.z + n.size);
    if (!this.frustum.intersectsBox(this.box)) return;
    n.chunk!.mesh.visible = true;
    // Nearest first, so what is hidden behind a ridge costs nothing.
    n.chunk!.mesh.renderOrder = -1000 + Math.min(900, d / 14);
    this.shown.push(n.chunk!);
  }

  private forget(n: Node) {
    if (!n.kids) return;
    for (const k of n.kids) this.forget(k);
    if (n.kids.every((k) => !k.kids && this.frame - k.used > 240)) {
      for (const k of n.kids) if (k.chunk) this.free(k);
      n.kids = null;
    }
  }

  private free(n: Node) {
    n.chunk!.mesh.visible = false;
    this.spare.push(n.chunk!);
    n.chunk = null;
    this.live--;
  }

  private chunk(): Chunk {
    const old = this.spare.pop();
    if (old) return old;
    const data = new Float32Array(WIDE * WIDE * 4);
    const attr = new THREE.BufferAttribute(data, 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('grid', this.grid);
    geo.setAttribute('data', attr);
    geo.setIndex(this.index);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    // Hidden until it is picked, or tiles built ahead of time get drawn over the right ones.
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, data, attr };
  }

  private ys = new Float32Array((SEG + 3) * (SEG + 3));

  private build(n: Node) {
    const c = n.chunk ?? this.chunk();
    if (!n.chunk) this.live++;
    n.chunk = c;
    const f = this.field;
    const step = n.size / SEG;
    const ys = this.ys;
    const W = SEG + 3;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) ys[j * W + i] = f.height(n.x + (i - 1) * step, n.z + (j - 1) * step, step);
    // What the next coarser chunk shows at the points they share.
    const half = SEG / 2 + 1;
    const coarse = n.level === 0 ? null : new Float32Array(half * half);
    if (coarse) for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) coarse[j * half + i] = f.height(n.x + i * 2 * step, n.z + j * 2 * step, step * 2);
    let low = Infinity;
    let high = -Infinity;
    const drop = n.size * 0.05 + 0.6;
    for (let j = 0; j < WIDE; j++)
      for (let i = 0; i < WIDE; i++) {
        const a = Math.min(SEG, Math.max(0, i - 1));
        const b = Math.min(SEG, Math.max(0, j - 1));
        const o = (b + 1) * W + a + 1;
        const y = ys[o]!;
        const nx = ys[o - 1]! - ys[o + 1]!;
        const nz = ys[o - W]! - ys[o + W]!;
        const k = 1 / Math.hypot(nx, nz, 2 * step);
        let p = y;
        if (coarse) {
          const u = a >> 1;
          const v = b >> 1;
          const oddA = a & 1;
          const oddB = b & 1;
          if (oddA && oddB) p = (coarse[v * half + u + 1]! + coarse[(v + 1) * half + u]!) / 2;
          else p = (coarse[v * half + u]! + coarse[(v + oddB) * half + u + oddA]!) / 2;
        }
        const skirt = a !== i - 1 || b !== j - 1 ? drop : 0;
        const at = (j * WIDE + i) * 4;
        c.data[at] = y - skirt;
        c.data[at + 1] = p - skirt;
        c.data[at + 2] = nx * k;
        c.data[at + 3] = nz * k;
        if (y < low) low = y;
        if (y > high) high = y;
      }
    n.low = low - 1;
    n.high = high + 1;
    c.attr.needsUpdate = true;
    c.mesh.matrix.makeScale(n.size, 1, n.size).setPosition(n.x, 0, n.z);
    c.mesh.matrixWorld.copy(c.mesh.matrix);
    c.mesh.matrixWorldNeedsUpdate = false;
  }

  dispose() {
    const done = (n: Node) => {
      n.chunk?.mesh.geometry.dispose();
      n.kids?.forEach(done);
    };
    done(this.root);
    for (const c of this.spare) c.mesh.geometry.dispose();
    this.material.dispose();
  }
}
