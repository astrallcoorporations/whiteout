import * as THREE from 'three';
import type { Mood } from './light';

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** The picture: one scene pass, a small bloom, and one pass that develops it like film. */
export class Screen {
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private quad = new THREE.Mesh(TRI, undefined as unknown as THREE.Material);
  private main: THREE.WebGLRenderTarget;
  private small: THREE.WebGLRenderTarget[] = [];
  private down: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private film: THREE.ShaderMaterial;
  private w = 1;
  private h = 1;

  constructor(private renderer: THREE.WebGLRenderer, samples: number) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.main = this.target(samples);
    for (let i = 0; i < 4; i++) this.small.push(this.target(0, false));
    this.down = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float cut;
        void main(){
          vec3 c = texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb;
          c = min(c * 0.25, vec3(24.0));
          float l = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c * max(l - cut, 0.0) / max(l, 0.001), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 d;
        void main(){
          vec3 c = texture2D(t, vUv).rgb * 0.227;
          c += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * 0.316;
          c += (texture2D(t, vUv + d * 3.231).rgb + texture2D(t, vUv - d * 3.231).rgb) * 0.0703;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.film = new THREE.ShaderMaterial({
      uniforms: {
        t: { value: null },
        b1: { value: null },
        b2: { value: null },
        px: { value: new THREE.Vector2() },
        expo: { value: 1 },
        warm: { value: 0.5 },
        rush: { value: 0 },
        time: { value: 0 },
        fade: { value: 0 },
        white: { value: 0 },
        aspect: { value: 1.7 },
        crisp: { value: 0 },
      },
      defines: { SMOOTH: samples ? 0 : 1 },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t, b1, b2; uniform vec2 px; uniform float expo, warm, rush, time, fade, white, aspect, crisp;
        vec3 film(vec3 x){
          // Hill's fit of the ACES curve: soft shoulder, so bright snow keeps its shape.
          x = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * x;
          x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
          return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * x, 0.0, 1.0);
        }
        vec3 pick(vec2 u){ return texture2D(t, u).rgb; }
        void main(){
          vec2 m = vUv - 0.5;
          vec3 c;
          float r2 = dot(m, m);
          #if SMOOTH == 1
            vec3 a = pick(vUv + vec2(-0.5, -0.5) * px), b = pick(vUv + vec2(0.5, -0.5) * px), d = pick(vUv + vec2(-0.5, 0.5) * px), e = pick(vUv + 0.5 * px);
            vec3 L = vec3(0.3, 0.6, 0.1);
            float la = sqrt(dot(a, L)), lb = sqrt(dot(b, L)), ld = sqrt(dot(d, L)), le = sqrt(dot(e, L));
            float lo = min(min(la, lb), min(ld, le)), hi = max(max(la, lb), max(ld, le));
            vec3 soft = 0.25 * (a + b + d + e);
            // Open snow and sky have no edges to smooth. Most of the picture stops here.
            if (hi - lo < 0.012 + hi * 0.03) c = soft;
            else {
            vec2 g = vec2((ld + le) - (la + lb), (la + ld) - (lb + le));
            float k = 1.0 / (min(abs(g.x), abs(g.y)) + max((la + lb + ld + le) * 0.03, 0.008));
            g = clamp(g * k, -6.0, 6.0) * px;
            vec3 c1 = 0.5 * (pick(vUv + g * -0.1667) + pick(vUv + g * 0.1667));
            vec3 c2 = c1 * 0.5 + 0.25 * (pick(vUv + g * -0.5) + pick(vUv + g * 0.5));
            float l2 = sqrt(dot(c2, L));
            c = (l2 < lo || l2 > hi) ? c1 : c2;
            }
            // Drawn smaller than the screen: bring the edges back, without halos.
            c = max(c + clamp((c - soft) * crisp * 1.6, -0.3 * c, 0.3 * c), 0.0);
          #else
            c = pick(vUv);
          #endif
          if (rush > 0.05 && r2 > 0.08) {
            // Only the edges streak, and only when you are really moving.
            vec2 s = m * rush * smoothstep(0.08, 0.4, r2) * 0.05;
            c = c * 0.34 + pick(vUv - s * 0.4) * 0.26 + pick(vUv - s * 0.75) * 0.22 + pick(vUv - s) * 0.18;
          }
          c += texture2D(b1, vUv).rgb * 0.10 + texture2D(b2, vUv).rgb * 0.18;
          c *= expo * (1.0 - r2 * 0.42);
          c = film(c * 1.5);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.06);
          // Blue into the shade, warmth into the light.
          c += (vec3(-0.012, -0.002, 0.030) * (1.0 - l) * (1.0 - l) + vec3(0.030, 0.008, -0.026) * l * l) * warm;
          c = mix(c, vec3(0.93, 0.96, 1.0), white) * (1.0 - fade);
          c = pow(max(c, 0.0), vec3(1.0 / 2.2));
          c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5) - 0.5) * 0.011;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
  }

  private target(samples: number, depth = true) {
    const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F', samples, depthBuffer: depth, generateMipmaps: false });
    t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    return t;
  }

  size(w: number, h: number) {
    w = Math.max(2, Math.round(w / 2) * 2);
    h = Math.max(2, Math.round(h / 2) * 2);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.main.setSize(w, h);
    this.small[0]!.setSize(w >> 2, h >> 2);
    this.small[1]!.setSize(w >> 2, h >> 2);
    this.small[2]!.setSize(w >> 4, h >> 4);
    this.small[3]!.setSize(w >> 4, h >> 4);
    this.film.uniforms['aspect']!.value = w / h;
  }

  /** `rush` 0..1 speed streaks, `fade` 0..1 to black, `white` 0..1 lost in the snow, `crisp` 0..1 sharpening. */
  look = { rush: 0, fade: 0, white: 0, crisp: 0 };

  /** Have the graphics card get everything in `scene` ready while the page carries on. */
  prepare(scene: THREE.Scene, camera: THREE.Camera): Promise<unknown> {
    const r = this.renderer;
    const shadows = r.shadowMap.enabled;
    // The same circumstances it will be drawn in, or it would all have to be done again.
    r.shadowMap.enabled = true;
    r.setRenderTarget(this.main);
    const done = r.compileAsync(scene, camera);
    r.setRenderTarget(null);
    r.shadowMap.enabled = shadows;
    return done;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, mood: Mood, time: number) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, camera);
    const pass = (mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
      this.quad.material = mat;
      r.setRenderTarget(to);
      r.render(this.scene, this.cam);
    };
    const [a, b, c, d] = this.small as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    const du = this.down.uniforms;
    du['t']!.value = this.main.texture;
    (du['px']!.value as THREE.Vector2).set(1 / this.w, 1 / this.h);
    du['cut']!.value = 1.15 / mood.exposure;
    pass(this.down, a);
    const bu = this.blur.uniforms;
    const step = bu['d']!.value as THREE.Vector2;
    bu['t']!.value = a.texture;
    step.set(4 / this.w, 0);
    pass(this.blur, b);
    bu['t']!.value = b.texture;
    step.set(0, 4 / this.h);
    pass(this.blur, a);
    du['t']!.value = a.texture;
    (du['px']!.value as THREE.Vector2).set(4 / this.w, 4 / this.h);
    du['cut']!.value = 0;
    pass(this.down, c);
    bu['t']!.value = c.texture;
    step.set(16 / this.w, 0);
    pass(this.blur, d);
    bu['t']!.value = d.texture;
    step.set(0, 16 / this.h);
    pass(this.blur, c);
    const f = this.film.uniforms;
    f['t']!.value = this.main.texture;
    f['b1']!.value = a.texture;
    f['b2']!.value = c.texture;
    (f['px']!.value as THREE.Vector2).set(1 / this.w, 1 / this.h);
    f['expo']!.value = mood.exposure;
    f['warm']!.value = mood.warmth;
    f['rush']!.value = this.look.rush;
    f['fade']!.value = this.look.fade;
    f['white']!.value = this.look.white;
    f['crisp']!.value = this.look.crisp;
    f['time']!.value = time % 61;
    pass(this.film, null);
  }

  dispose() {
    this.main.dispose();
    for (const s of this.small) s.dispose();
    this.down.dispose();
    this.blur.dispose();
    this.film.dispose();
  }
}
