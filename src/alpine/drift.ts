import * as THREE from 'three';
import { hash, type Field } from './field';
import { SHADOW_GLSL } from './ground';
import { AIR_GLSL, LIT_GLSL, type Air } from './light';

const RINGS = 10;
const SPOKES = 28;
const WIDE = 1.75; // metres from the middle to where it runs out into the slope

/** The heap over someone who went into the snow, and the hole they leave when they are pulled out of it. */
export class Drift {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pos: THREE.BufferAttribute;
  private pit: THREE.BufferAttribute;
  private x = 0;
  private z = 0;
  private grown = 0;
  private open = 0;
  private want = 0;
  private seed = 1;

  constructor(private field: Field, air: Air, shadow: Record<string, THREE.IUniform>, snow: THREE.Texture, shade: THREE.Texture) {
    const n = RINGS * SPOKES + 1;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    // How far out (0 the middle, 1 the edge), and how deep in the hole.
    this.pit = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    geo.setAttribute('position', this.pos);
    geo.setAttribute('pit', this.pit);
    const idx: number[] = [];
    for (let j = 0; j < SPOKES; j++) {
      const k = (j + 1) % SPOKES;
      idx.push(0, 1 + k, 1 + j);
      for (let i = 0; i < RINGS - 1; i++) {
        const a = 1 + i * SPOKES;
        const b = a + SPOKES;
        idx.push(a + j, a + k, b + j, a + k, b + k, b + j);
      }
    }
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...air, ...shadow, tSnow: { value: snow }, tShade: { value: shade } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec2 pit; uniform sampler2D tShade;
        varying vec3 vP, vN; varying vec2 vPit; varying float vS;
        void main(){
          vP = position; vN = normal; vPit = pit;
          vS = smoothstep(0.455, 0.545, textureLod(tShade, (vP.xz + 6144.0) / 12288.0, 0.0).r);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vP, vN; varying vec2 vPit; varying float vS;
        uniform sampler2D tSnow;
        ${AIR_GLSL}
        ${LIT_GLSL}
        ${SHADOW_GLSL}
        void main(){
          vec3 g = normalize(vN);
          if (g.y < 0.0) g = -g;
          vec3 v = normalize(cameraPosition - vP);
          vec2 b = (texture2D(tSnow, vP.xz * 0.41).rg - 0.5) * 0.7 + (texture2D(tSnow, vP.zx * 1.3).rg - 0.5) * 0.9;
          vec3 n = normalize(vec3(g.x + b.x * g.y, g.y, g.z + b.y * g.y));
          float sun = vS * riderShade(vP + g * 0.06) * (1.0 - vPit.y * 0.55);
          vec3 c = vec3(0.84, 0.90, 1.0) * snowLight(n, v, sun, 1.0 - vPit.y * 0.5, 0.0);
          gl_FragColor = vec4(air(c, vP), 1.0 - smoothstep(0.7, 1.0, vPit.x));
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  hide() {
    this.mesh.visible = false;
  }

  /** Someone has just gone in. */
  start() {
    this.grown = this.open = this.want = 0;
    this.seed = 1 + Math.floor(Math.random() * 900);
    this.mesh.visible = true;
  }

  /** The snow closes over x, z. */
  settle(x: number, z: number, grown: number) {
    if (grown === this.grown && grown === 1) return;
    this.x = x;
    this.z = z;
    this.grown = grown;
    this.shape();
  }

  /** Pulled out: only the hole is left. */
  burst() {
    this.want = 1;
  }

  update(dt: number) {
    if (!this.mesh.visible || this.open >= this.want) return;
    this.open = Math.min(this.want, this.open + dt * 7);
    this.shape();
  }

  private shape() {
    const { field, pos, pit, seed, open } = this;
    const set = (i: number, u: number, a: number, k: number) => {
      const lump = hash(k, Math.round(u * RINGS), seed);
      const r = u * WIDE * (1 + 0.16 * hash(k, 3, seed + 7));
      const x = this.x + Math.cos(a) * r;
      const z = this.z + Math.sin(a) * r;
      const edge = 1 - u * u;
      const heap = 0.5 * edge * Math.sqrt(edge) + 0.09 * lump * edge;
      // A ring of thrown-up snow round a hollow.
      const ring = Math.exp(-(((u - 0.56) / 0.17) ** 2)) * (0.34 + 0.14 * lump) + 0.03 * edge;
      const y = field.drawn(x, z) + 0.012 + (heap + (ring - heap) * open) * this.grown;
      pos.setXYZ(i, x, y, z);
      pit.setXY(i, u, open * Math.max(0, 1 - u / 0.45));
    };
    set(0, 0, 0, 0);
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SPOKES; j++) set(1 + i * SPOKES + j, (i + 1) / RINGS, (j / SPOKES) * Math.PI * 2, j);
    pos.needsUpdate = pit.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
