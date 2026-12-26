import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { paintFrost } from './frost';

const LensShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    ice: { value: null as THREE.Texture | null },
    /** Light path only: what shines brighter than lit snow, at a quarter of the size. */
    bright: { value: null as THREE.Texture | null },
    blur: { value: 0 },
    rush: { value: 0 },
    golden: { value: 0 },
    amber: { value: 0 },
    frost: { value: 0 },
    rage: { value: 0 },
    danger: { value: 0 },
    focus: { value: 0 },
    flash: { value: 0 },
    time: { value: 0 },
    sun: { value: new THREE.Vector3(0.5, 1.2, 0) }, // screen position, and strength in z
    sunColor: { value: new THREE.Color(0xffd9a8) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D ice; uniform sampler2D bright;
    uniform float blur, rush, golden, amber, frost, rage, danger, focus, flash, time;
    uniform vec3 sun; uniform vec3 sunColor;
    varying vec2 vUv;
    #ifdef LITE
      // The light path skips the separate output pass, so tone map here.
      // Gather in plain light and convert once at the end: converting every sample cost more than the whole scene.
      vec3 grab(vec2 p){ return texture2D(tDiffuse, p).rgb; }
      vec3 finish(vec3 c){ return linearToOutputTexel(vec4(toneMapping(c), 1.0)).rgb; }
      #define BRIGHT vec2(1.05, 2.1)
      #define TAPS 3
    #else
      vec3 grab(vec2 p){ return texture2D(tDiffuse, p).rgb; }
      vec3 finish(vec3 c){ return c; }
      #define BRIGHT vec2(0.8, 1.0)
      #define TAPS 7
    #endif
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main(){
      vec2 uv = vUv;
      vec2 q = abs(uv - 0.5) * 2.0;
      float edge = pow(pow(q.x, 3.0) + pow(q.y, 3.0), 0.3333);

      // Ice grows inward from the rim of the goggles and bends the light behind it.
      float crystal = 0.0;
      float m = 0.0;
      if (frost > 0.004) {
      crystal = texture2D(ice, uv).r;
      float lo = 1.5 - frost * 0.62;
      m = smoothstep(lo, lo + 0.42, edge + crystal * 0.42) * smoothstep(0.0, 0.1, frost);
      vec2 px = vec2(0.004);
      vec2 grad = vec2(
        texture2D(ice, uv + vec2(px.x, 0.0)).r - texture2D(ice, uv - vec2(px.x, 0.0)).r,
        texture2D(ice, uv + vec2(0.0, px.y)).r - texture2D(ice, uv - vec2(0.0, px.y)).r);
      uv += grad * m * 0.07;
      }

      // Light radial motion blur. The middle, where you are looking, always stays sharp.
      vec2 dir = vec2(0.5, 0.52) - uv;
      float amount = blur * smoothstep(0.22, 0.75, length(dir)) + m * 0.02;
      float jitter = hash(gl_FragCoord.xy + time) * 0.6;
      float split = (rage * 0.006 + blur * 0.012) * edge;
      vec3 col = vec3(0.0);
      if (amount < 0.0015 && split < 0.0008) col = grab(uv);
      else {
        for (int i = 0; i < TAPS; i++) {
          vec2 p = uv + dir * amount * (float(i) + jitter) / float(TAPS);
          #ifdef LITE
            col += grab(p);
          #else
            col.r += grab(p + dir * split).r;
            col.g += grab(p).g;
            col.b += grab(p - dir * split).b;
          #endif
        }
        col /= float(TAPS);
      }
      col = finish(col);

      // Sunlight in the lens: shafts streaming from bright sky, a wide warm glow, and a faint ghost.
      if (sun.z > 0.01) {
        float aspect = dFdx(vUv.x) > 0.0 ? dFdy(vUv.y) / dFdx(vUv.x) : 1.6;
        vec2 toSun = sun.xy - vUv;
        float shafts = 0.0;
        vec2 stepTo = toSun * 0.26;
        vec2 at = vUv + stepTo * hash(gl_FragCoord.xy + time);
        for (int i = 0; i < 3; i++) {
          vec2 s = clamp(at, 0.002, 0.998);
          #ifdef LITE
            float shine = texture2D(bright, s).a;
          #else
            float shine = smoothstep(BRIGHT.x, BRIGHT.y, dot(grab(s), vec3(0.34, 0.33, 0.33)));
          #endif
          shafts += shine * (1.0 - float(i) * 0.23) * 1.6;
          at += stepTo;
        }
        float reach = length(toSun * vec2(aspect, 1.0));
        float glow = exp(-reach * 2.1);
        col += sunColor * sun.z * (shafts * 0.09 * exp(-reach * 1.1) + glow * 0.3);
        vec2 ghost = (vec2(0.5) - sun.xy) * 0.55 + 0.5;
        float ring = length((vUv - ghost) * vec2(aspect, 1.0));
        col += sunColor.bgr * sun.z * smoothstep(0.07, 0.05, ring) * 0.035;
        // A starburst, as through a stopped-down lens: long thin points turning very slowly.
        float spin = atan(toSun.y, toSun.x * aspect) + time * 0.02;
        float points = pow(abs(cos(spin * 4.0)), 150.0) + 0.45 * pow(abs(cos(spin * 4.0 + 0.6)), 260.0);
        float burst = points * exp(-reach * 5.0) + exp(-reach * 19.0) * 1.1;
        col += mix(sunColor * 0.95, vec3(1.0, 0.72, 0.34), amber) * sun.z * burst * (0.22 + golden * 0.75);
        // Coloured ghosts strung out across the frame from the sun.
        if (golden > 0.02) {
          for (int i = 0; i < 3; i++) {
            float k = 0.5 + float(i) * 0.42;
            vec2 c = sun.xy + (vec2(0.5) - sun.xy) * 2.0 * k;
            float d = length((vUv - c) * vec2(aspect, 1.0));
            vec3 tint = i == 0 ? vec3(1.0, 0.45, 0.2) : i == 1 ? vec3(0.35, 0.8, 0.5) : vec3(0.6, 0.35, 0.8);
            col += tint * smoothstep(0.05 + 0.03 * float(i), 0.0, d) * 0.13 * golden * sun.z;
          }
        }
      }

      // Glow: anything brighter than lit snow spills into what is next to it.
      vec3 glowSum = vec3(0.0);
      float tall = dFdx(vUv.x) > 0.0 ? abs(dFdy(vUv.y) / dFdx(vUv.x)) : 1.6;
      #ifdef LITE
      // The small buffer is soft already, so a few fixed taps do, with no grain.
      for (int i = 0; i < 5; i++) {
        float ga = float(i) * 2.39996;
        float gr = 0.005 + 0.009 * float(i);
        glowSum += texture2D(bright, clamp(vUv + vec2(cos(ga), sin(ga) * tall) * gr, 0.001, 0.999)).rgb * 0.8;
      }
      #else
      for (int i = 0; i < 4; i++) {
        float ga = (float(i) + hash(gl_FragCoord.xy + time) * 0.8) * 2.39996;
        float gr = 0.007 + 0.012 * float(i);
        vec3 g = grab(clamp(vUv + vec2(cos(ga), sin(ga) * tall) * gr, 0.001, 0.999));
        glowSum += min(g, vec3(1.6)) * smoothstep(BRIGHT.x, BRIGHT.y, dot(g, vec3(0.34, 0.33, 0.33)));
      }
      #endif
      col += glowSum * vec3(1.06, 0.98, 0.86) * 0.05;

      // Grade: heavy contrast, steel-blue shadows under amber light, and a little film grain.
      col = min(col, vec3(1.0));
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      // A touch more colour than neutral. The shade is blue enough already; more would push it to navy.
      col = clamp(mix(vec3(l), col, 1.03), 0.0, 1.0);
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.5);
      col += mix(vec3(-0.012, 0.004, 0.022), vec3(0.03, 0.014, -0.02), l);
      col += (hash(gl_FragCoord.xy * 0.71 + time) - 0.5) * 0.02;
      // Golden hour: everything facing away from the sun falls to silhouette, and the air itself turns amber.
      if (golden > 0.004) {
        float g = dot(col, vec3(0.3, 0.55, 0.15));
        vec3 dusk = mix(vec3(0.035, 0.016, 0.012), vec3(1.06, 0.6, 0.24), smoothstep(0.12, 0.95, g));
        dusk += vec3(0.32, 0.3, 0.2) * smoothstep(0.82, 1.15, g);
        col = mix(col, mix(dusk, col * dusk * 1.5, 0.3), golden * 0.86 * amber);
        // Elsewhere only the contrast of shooting into the light.
        col = mix(col, col * smoothstep(-0.1, 0.75, g) * 1.12, golden * 0.6 * (1.0 - amber));
      }
      // Focus: the world drains to cold steel while anything gold or red keeps its colour.
      if (focus > 0.004) {
        float warm = smoothstep(0.08, 0.32, col.r - col.b);
        vec3 cold = vec3(l) * vec3(0.5, 0.78, 1.12) + vec3(0.0, 0.012, 0.045);
        col = mix(col, cold, focus * 0.85 * (1.0 - warm));
        col *= 1.0 + warm * focus * 0.25;
        col *= 1.0 - focus * 0.6 * smoothstep(0.45, 1.35, edge);
      }
      col *= 1.0 - smoothstep(0.75, 1.5, edge) * 0.32;

      vec3 iceCol = mix(vec3(0.52, 0.73, 0.94), vec3(1.0), crystal) + pow(crystal, 5.0) * 0.35;
      float glint = step(0.9965, hash(floor(vUv * 260.0))) * (0.5 + 0.5 * sin(time * 5.0 + hash(floor(vUv * 260.0) + 3.0) * 40.0));
      col = mix(col, iceCol, m * (0.42 + 0.5 * crystal));
      col += glint * m * 0.8;

      // Speed lines: thin white streaks tearing outward past the edge of your sight, never over the road ahead.
      if (rush > 0.01) {
        vec2 d = (vUv - vec2(0.5, 0.54)) * vec2(1.6, 1.0);
        float lane = atan(d.y, d.x) * 34.0;
        float id = floor(lane);
        float far = length(d);
        float r1 = hash(vec2(id, 3.7));
        float run = fract(far * (0.5 + r1 * 0.5) - time * (2.4 + r1 * 2.2) + r1 * 9.0);
        float thin = 1.0 - smoothstep(0.0, 0.16 + 0.2 * r1, abs(fract(lane) - 0.5));
        float streak = thin * smoothstep(0.55, 0.95, run) * (1.0 - smoothstep(0.95, 1.0, run)) * step(0.5, r1);
        col = mix(col, vec3(1.0), streak * rush * smoothstep(0.42, 1.0, far) * 0.5);
      }

      // Powder curls in from the sides as the avalanche closes.
      float drift = 0.5 + 0.5 * sin(vUv.y * 9.0 - time * 7.0 + sin(vUv.x * 13.0 + time * 3.0) * 2.0);
      float cloud = smoothstep(1.1 - danger * 0.55, 1.5, edge + drift * 0.28) * danger;
      col = mix(col, vec3(0.9, 0.94, 1.0), cloud * 0.8);

      float rim = smoothstep(0.6, 1.25, edge) * rage;
      col = mix(col, vec3(1.0, 0.72, 0.16), rim * (0.4 + 0.12 * sin(time * 16.0)));
      col = mix(col, vec3(1.0), flash);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/** Four soft samples cover every pixel of the picture. Colour that glows, and how much of it, in alpha. */
const BrightShader = {
  vertexShader: LensShader.vertexShader,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 texel; varying vec2 vUv;
    void main(){
      vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) c += min(texture2D(tDiffuse, vUv + texel * vec2(i < 2 ? -1.0 : 1.0, mod(float(i), 2.0) * 2.0 - 1.0)).rgb, vec3(8.0));
      c *= 0.25;
      float a = smoothstep(1.05, 2.1, dot(c, vec3(0.34, 0.33, 0.33)));
      gl_FragColor = vec4(min(c, vec3(1.6)) * a, a);
    }`,
};

const Scrub = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = vec4(min(c.rgb, vec3(64.0)), c.a);
    }`,
};

export interface LensState {
  sun: THREE.Vector3;
  sunColor: THREE.Color;
  blur: number;
  rush: number;
  /** 0..1: the trick camera's sunset. */
  golden: number;
  /** 1 on the golden mountain, where that sunset turns everything amber. 0 elsewhere: same shot, its own light. */
  amber: number;
  frost: number;
  rage: number;
  danger: number;
  focus: number;
  flash: number;
  time: number;
}

/**
 * Full: multisampled scene, bloom, tone mapping, lens. Lite: scene, then everything else in one pass.
 * On integrated graphics the difference is several times the frame rate.
 */
/** The ice is painted once and kept: every quality level looks through the same one. */
let ice: HTMLCanvasElement | null = null;
let painting: Generator<void, void> | null = null;

export class Post {
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  private quad: FullScreenQuad | null = null;
  private small: THREE.WebGLRenderTarget | null = null;
  private sift: FullScreenQuad | null = null;
  private uniforms: Record<string, THREE.IUniform>;
  private iceTexture: THREE.CanvasTexture;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.Camera, lite: boolean) {
    if (!ice) {
      ice = document.createElement('canvas');
      painting = paintFrost(ice);
    }
    this.iceTexture = new THREE.CanvasTexture(ice);

    if (lite) {
      this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      const material = new THREE.ShaderMaterial({
        ...LensShader,
        uniforms: THREE.UniformsUtils.clone(LensShader.uniforms),
        defines: { LITE: '' },
        depthTest: false,
        depthWrite: false,
      });
      this.uniforms = material.uniforms;
      this.uniforms['tDiffuse']!.value = this.target.texture;
      this.quad = new FullScreenQuad(material);
      this.small = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
      this.sift = new FullScreenQuad(
        new THREE.ShaderMaterial({ ...BrightShader, uniforms: { tDiffuse: { value: this.target.texture }, texel: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false }),
      );
      this.uniforms['bright']!.value = this.small.texture;
    } else {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(renderer, target);
      this.composer.setPixelRatio(1);
      this.composer.addPass(new RenderPass(scene, camera));
      // One bad pixel (NaN or infinity) anywhere would be blurred by the bloom into a big black block. Scrub them first.
      this.composer.addPass(new ShaderPass(Scrub));
      // Snow is bright, so only true highlights (sun, sparkle, gates) may bloom.
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.6, 1.25);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      const lens = new ShaderPass(LensShader);
      this.uniforms = lens.uniforms;
      this.composer.addPass(lens);
    }
    this.uniforms['ice']!.value = this.iceTexture;
  }

  resize(w: number, h: number) {
    this.composer?.setSize(w, h);
    this.target?.setSize(w, h);
    if (!this.sift) return;
    this.small!.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    ((this.sift.material as THREE.ShaderMaterial).uniforms['texel']!.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  /** Paint the ice for `ms`. True while there is more to do. */
  paint(ms: number): boolean {
    if (!painting) return false;
    const end = performance.now() + ms;
    while (!painting.next().done) if (performance.now() > end) return true;
    painting = null;
    this.iceTexture.needsUpdate = true;
    return false;
  }

  /** Have the graphics card prepare what `thing` is made of, without waiting for it. */
  compile(thing: THREE.Object3D): Promise<unknown> {
    // What a material compiles to depends on where it is drawn, so aim at the same place `render` does.
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.composer?.readBuffer ?? this.target);
    const done = this.renderer.compileAsync(thing, this.camera, this.scene);
    this.renderer.setRenderTarget(before);
    return done;
  }

  render(state: LensState) {
    if (painting) this.paint(Infinity);
    for (const [k, v] of Object.entries(state)) this.uniforms[k]!.value = v;
    if (this.composer) {
      this.composer.render();
      return;
    }
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(this.small);
    this.sift!.render(this.renderer);
    this.renderer.setRenderTarget(null);
    this.quad!.render(this.renderer);
  }

  dispose() {
    this.bloom?.dispose();
    this.composer?.dispose();
    this.target?.dispose();
    this.small?.dispose();
    for (const quad of [this.quad, this.sift]) {
      (quad?.material as THREE.Material | undefined)?.dispose();
      quad?.dispose();
    }
    this.iceTexture.dispose();
  }
}
