import * as THREE from 'three';
import { AIR_GLSL, LIT_GLSL, type Air } from './light';
import { hash } from './field';
import { CELL, FIR_TALL, type Tree } from './scatter';

export interface FirArt {
  color: THREE.Texture;
  normal: THREE.Texture;
  boughColor: THREE.Texture;
  boughNormal: THREE.Texture;
  /** Four firs, each up close and at middle distance. */
  near: THREE.BufferGeometry[];
  mid: THREE.BufferGeometry[];
}

interface Patch {
  mesh: THREE.Mesh;
  box: THREE.Box3;
  trees: Tree[];
  /** Planted by hand, on top of what grows here. */
  extra?: boolean;
}

const NEEDLES = /* glsl */ `
  vec3 firLight(vec3 albedo, vec3 n, vec3 v, float sun, float ao){
    float l = dot(n, uSun);
    float lit = clamp((l + 0.25) / 1.25, 0.0, 1.0);
    // Sun coming through the needles from behind, and the bright rim it leaves.
    float ahead = max(dot(-v, uSun), 0.0);
    float through = ahead * ahead * ahead * 0.55 * (1.0 - max(l, 0.0) * 0.5);
    float white = smoothstep(0.28, 0.6, albedo.b);
    vec3 c = albedo * uSunCol * sun * (lit * lit * 0.95 + through * mix(vec3(0.75, 0.8, 0.35), vec3(0.9), white)) * mix(ao, 1.0, 0.45);
    return c + albedo * ambientOn(vec3(n.x * 0.6, n.y * 0.6 + 0.4, n.z * 0.6), 1.0) * ao * 1.05;
  }
`;

/** Every fir on the mountain: real branches near you, pictures of the same trees further off. */
export class Forest {
  readonly group = new THREE.Group();
  private patches: Patch[] = [];
  private cards: THREE.ShaderMaterial;
  private bark: THREE.ShaderMaterial;
  private near: THREE.InstancedMesh[] = [];
  private mid: THREE.InstancedMesh[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  /** Metres out to which trees are whole, simplified, and drawn at all. */
  reach = { near: 46, mid: 110, far: 2300 };
  drawn = 0;

  constructor(trees: Tree[], air: Air, art: FirArt, coverage: boolean) {
    const frag = coverage ? 'a = clamp((a - 0.42) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0); if (a < 0.02) discard;' : 'if (a < 0.42) discard; a = 1.0;';
    this.cards = new THREE.ShaderMaterial({
      uniforms: { ...air, tColor: { value: art.color }, tNormal: { value: art.normal }, uFrom: { value: 100 }, uTo: { value: 2300 } },
      alphaToCoverage: coverage,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 at; attribute vec4 how;
        uniform float uFrom, uTo;
        varying vec2 vUv, vSun; varying vec3 vP, vR, vF; varying float vD, vH, vMix;
        const float TALL[4] = float[4](${FIR_TALL.map((v) => v.toFixed(2)).join(', ')});
        void main(){
          int k = int(how.x + 0.5);
          float tall = TALL[k] * at.w / 0.98;
          vec3 to = cameraPosition - at.xyz;
          vD = length(to);
          vF = normalize(vec3(to.x, 0.0, to.z));
          vR = vec3(vF.z, 0.0, -vF.x);
          float flip = how.y > 0.0 ? 1.0 : -1.0;
          vec2 q = position.xy;
          if (k == 2) q.x *= 0.54; // the slim one
          float show = step(uFrom - 14.0, vD) * step(vD, uTo);
          vP = at.xyz + (vR * q.x * tall * 0.5 + vec3(0.0, (q.y - 0.01) * tall, 0.0)) * show;
          vUv = vec2((float(k) + 0.5 + q.x * flip * 0.995) * 0.25, 1.0 - (step(1.57, abs(how.y)) + 1.0 - q.y) * 0.5);
          vR *= flip;
          vH = q.y; vSun = how.zw;
          vMix = smoothstep(uFrom - 14.0, uFrom, vD) * (1.0 - smoothstep(uTo * 0.86, uTo, vD));
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tColor, tNormal;
        varying vec2 vUv, vSun; varying vec3 vP, vR, vF; varying float vD, vH, vMix;
        ${AIR_GLSL}
        ${LIT_GLSL}
        ${NEEDLES}
        void main(){
          vec4 t = texture2D(tColor, vUv);
          // Small mips average the gaps away. Give the tree its body back.
          float a = t.a * (1.0 + smoothstep(120.0, 900.0, vD) * 0.75);
          if (vMix < 0.99 && vMix < fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;
          ${frag}
          vec4 nt = texture2D(tNormal, vUv);
          vec3 k = nt.xyz * 2.0 - 1.0;
          vec3 n = normalize(vR * k.x + vec3(0.0, k.y, 0.0) + vF * k.z);
          float sun = mix(vSun.x, vSun.y, smoothstep(0.1, 0.8, vH));
          vec3 c = firLight(t.rgb, n, normalize(cameraPosition - vP), sun, nt.a);
          gl_FragColor = vec4(air(c, vP), a);
        }`,
    });
    this.bark = new THREE.ShaderMaterial({
      uniforms: { ...air, tColor: { value: art.boughColor }, tNormal: { value: art.boughNormal }, uFocus: { value: new THREE.Vector3(0, 1e5, 0) } },
      alphaToCoverage: coverage,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec2 sunny; attribute vec3 color;
        uniform float uTime;
        varying vec2 vUv; varying vec3 vP, vN, vC; varying float vSun;
        void main(){
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          float gust = sin(uTime * 1.3 + w.x * 0.11 + w.z * 0.07) * 0.6 + sin(uTime * 2.9 + w.x * 0.9 + w.y * 0.6) * 0.4;
          w.xz += gust * color.b * vec2(0.09, 0.05);
          vP = w.xyz;
          vN = mat3(modelMatrix * instanceMatrix) * normal;
          vUv = uv; vC = color;
          vSun = mix(sunny.x, sunny.y, smoothstep(1.0, 11.0, position.y));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tColor, tNormal;
        varying vec2 vUv; varying vec3 vP, vN, vC; varying float vSun;
        uniform vec3 uFocus;
        ${AIR_GLSL}
        ${LIT_GLSL}
        ${NEEDLES}
        void main(){
          // Whatever stands between you and the rider opens up around them, as a round hole on the screen.
          vec3 line = uFocus - cameraPosition, here = vP - cameraPosition;
          float along = dot(here, line) / dot(line, line);
          float open = (1.0 - smoothstep(0.82, 0.98, along)) * (1.0 - smoothstep(1.3, 2.7, length(here - line * along) / max(along, 0.02)));
          if (open * 1.02 > fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;
          vec4 t = texture2D(tColor, vUv);
          float trunk = step(0.5, vC.g);
          float a = max(t.a, trunk);
          ${frag}
          vec3 n = normalize(vN);
          vec4 nt = texture2D(tNormal, vUv);
          vec3 dx = dFdx(vP), dy = dFdy(vP);
          vec2 ux = dFdx(vUv), uy = dFdy(vUv);
          vec3 T = normalize(dx * uy.y - dy * ux.y + 1e-6);
          vec3 B = normalize(cross(n, T));
          vec3 k = nt.xyz * 2.0 - 1.0;
          n = normalize(n * 1.1 + (T * k.x + B * k.y) * 0.7 * (1.0 - trunk));
          vec3 albedo = mix(t.rgb, vec3(0.105, 0.082, 0.070) * (0.7 + 0.6 * fract(sin(floor(vP.y * 9.0) * 12.9) * 437.5)), trunk);
          vec3 c = firLight(albedo, n, normalize(cameraPosition - vP), vSun, vC.r * mix(1.0, nt.a, 0.6));
          gl_FragColor = vec4(air(c, vP), a);
        }`,
    });

    this.sow(trees);
    const make = (geo: THREE.BufferGeometry, count: number) => {
      const g = geo.clone();
      g.setAttribute('sunny', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(g, this.bark, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.renderOrder = -1100;
      this.group.add(mesh);
      return mesh;
    };
    this.near = art.near.map((g) => make(g, 110));
    this.mid = art.mid.map((g) => make(g, 420));
  }

  /** Put trees in the ground, a square of forest at a time. */
  private sow(trees: Tree[], extra = false) {
    const cells = new Map<string, Tree[]>();
    for (const t of trees) {
      const key = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
      const at = cells.get(key);
      if (at) at.push(t);
      else cells.set(key, [t]);
    }
    // Cut to the outline of a fir. A square card is mostly empty air, and the chip has to look at all of it.
    const quad = new THREE.BufferAttribute(new Float32Array([-0.485, 0, 0, 0.485, 0, 0, -0.44, 0.5, 0, 0.44, 0.5, 0, -0.095, 1, 0, 0.095, 1, 0]), 3);
    const index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]), 1);
    for (const list of cells.values()) {
      // In no order, so that leaving out the last of them thins the wood evenly.
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor((hash(i, list.length, 431) * 0.5 + 0.5) * i);
        [list[i], list[j]] = [list[j]!, list[i]!];
      }
      const at = new Float32Array(list.length * 4);
      const how = new Float32Array(list.length * 4);
      const box = new THREE.Box3();
      const p = new THREE.Vector3();
      list.forEach((t, i) => {
        at.set([t.x, t.y, t.z, t.scale], i * 4);
        how.set([t.kind, t.turn || 0.01, t.low, t.high], i * 4);
        box.expandByPoint(p.set(t.x - 4, t.y, t.z - 4)).expandByPoint(p.set(t.x + 4, t.y + 20, t.z + 4));
      });
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', quad);
      geo.setIndex(index);
      geo.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
      geo.setAttribute('how', new THREE.InstancedBufferAttribute(how, 4));
      geo.instanceCount = list.length;
      const mesh = new THREE.Mesh(geo, this.cards);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.patches.push({ mesh, box, trees: list, extra });
    }
  }

  /** Trees somebody planted, in place of the last lot. The mountain's own that are `gone` leave the picture. */
  replant(extra: Tree[]) {
    this.patches = this.patches.filter((p) => {
      if (!p.extra) return true;
      this.group.remove(p.mesh);
      p.mesh.geometry.dispose();
      return false;
    });
    for (const p of this.patches) {
      const at = (p.mesh.geometry as THREE.BufferGeometry).getAttribute('at') as THREE.InstancedBufferAttribute;
      let fresh = false;
      p.trees.forEach((t, i) => {
        const w = t.gone ? 0 : t.scale;
        if (Math.abs(at.getW(i) - w) < 1e-4) return;
        at.setW(i, w);
        fresh = true;
      });
      if (fresh) at.needsUpdate = true;
    }
    this.sow(extra, true);
    this.last.set(1e9, 0, 0);
  }

  /** The light has moved: how much of it each tree gets. */
  relight() {
    for (const p of this.patches) {
      const how = (p.mesh.geometry as THREE.BufferGeometry).getAttribute('how') as THREE.InstancedBufferAttribute;
      p.trees.forEach((t, i) => {
        how.setZ(i, t.low);
        how.setW(i, t.high);
      });
      how.needsUpdate = true;
    }
    this.last.set(1e9, 0, 0);
  }

  /** `focus` is the rider, who is never hidden behind a tree. */
  update(camera: THREE.PerspectiveCamera, focus: THREE.Vector3) {
    // Further off than a chase camera ever is, it is a view of the mountain and the trees stay whole.
    const seen = this.bark.uniforms['uFocus']!.value as THREE.Vector3;
    if (camera.position.distanceToSquared(focus) < 22 * 22) seen.set(focus.x, focus.y + 0.9, focus.z);
    else seen.set(focus.x, 1e5, focus.z);
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    const p = camera.position;
    const { far, mid } = this.reach;
    this.cards.uniforms['uFrom']!.value = mid;
    this.cards.uniforms['uTo']!.value = far;
    this.drawn = 0;
    for (const c of this.patches) {
      const d = c.box.distanceToPoint(p);
      c.mesh.visible = d < far && this.frustum.intersectsBox(c.box);
      if (!c.mesh.visible) continue;
      c.mesh.renderOrder = -1000 + Math.min(900, d / 14);
      // Far off, half as many hold the same slope.
      const some = Math.ceil(c.trees.length * (d > 1300 ? 0.5 : d > 800 ? 0.72 : 1));
      (c.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = some;
      this.drawn += some;
    }
    if (this.last.distanceToSquared(p) > 9) this.gather(p);
  }

  private gather(p: THREE.Vector3) {
    this.last.copy(p);
    const { near, mid } = this.reach;
    const m = this.m;
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (const i of [...this.near, ...this.mid]) i.count = 0;
    for (const c of this.patches) {
      if (c.box.distanceToPoint(p) > mid) continue;
      for (const t of c.trees) {
        if (t.gone) continue;
        const d = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
        if (d > mid + 1) continue;
        const mesh = (d < near ? this.near : this.mid)[t.kind]!;
        if (mesh.count >= mesh.instanceMatrix.count) continue;
        const i = mesh.count++;
        m.compose(at.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), s.setScalar(t.scale));
        mesh.setMatrixAt(i, m);
        (mesh.geometry.getAttribute('sunny') as THREE.InstancedBufferAttribute).setXY(i, t.low, t.high);
      }
    }
    for (const i of [...this.near, ...this.mid]) {
      i.visible = i.count > 0;
      if (!i.count) continue;
      i.instanceMatrix.needsUpdate = true;
      i.geometry.getAttribute('sunny').needsUpdate = true;
    }
  }

  dispose() {
    for (const p of this.patches) p.mesh.geometry.dispose();
    for (const i of [...this.near, ...this.mid]) {
      i.geometry.dispose();
      i.dispose();
    }
    this.cards.dispose();
    this.bark.dispose();
  }
}
