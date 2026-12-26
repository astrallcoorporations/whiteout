import * as THREE from 'three';
import { AIR_GLSL, type Air, type Mood } from './light';

/** The sky itself: sun, drifting high cloud, stars and the northern lights. Drawn last, only where nothing stands. */
export class Dome {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(air: Air, noise: THREE.Texture) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...air, tNoise: { value: noise }, uInv: { value: new THREE.Matrix4() }, uCloud: { value: 0.4 }, uStars: { value: 0 }, uAurora: { value: 0 } },
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      vertexShader: /* glsl */ `
        uniform mat4 uInv; varying vec3 vR;
        void main(){
          vec4 a = uInv * vec4(position.xy, 1.0, 1.0);
          vR = a.xyz / a.w - cameraPosition;
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vR; uniform sampler2D tNoise; uniform float uCloud, uStars, uAurora;
        ${AIR_GLSL}
        float cloud(vec2 p){
          vec2 q = p + (texture2D(tNoise, p * 0.31).rg - 0.5) * 0.35;
          return texture2D(tNoise, q).r * 0.5 + texture2D(tNoise, q * 2.3 + 0.3).g * 0.28 + texture2D(tNoise, q * 5.1).b * 0.15 + texture2D(tNoise, q * 11.0).r * 0.07;
        }
        void main(){
          vec3 d = normalize(vR);
          vec3 c = skyBase(d);
          float up = max(d.y, 0.0);
          float s = max(dot(d, uDisc), 0.0);
          if (uStars > 0.0) {
            vec2 g = vec2(atan(d.x, d.z) * 60.0, d.y * 90.0);
            vec2 id = floor(g);
            float h = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
            vec2 o = fract(g) - 0.5 - (vec2(fract(h * 91.7), fract(h * 37.3)) - 0.5) * 0.6;
            c += vec3(0.8, 0.9, 1.0) * step(0.93, h) * smoothstep(0.09, 0.0, length(o)) * (0.4 + 0.6 * fract(h * 511.0)) * smoothstep(0.02, 0.25, up) * uStars;
          }
          if (uAurora > 0.0) {
            for (int i = 0; i < 3; i++) {
              float fi = float(i);
              vec2 p = d.xz / (up + 0.16) * (0.5 + fi * 0.12);
              float wave = p.y * 0.8 + sin(p.x * 1.3 + uTime * 0.05 + fi * 2.1) * 0.35 + (texture2D(tNoise, p * 0.06 + uTime * 0.0012).r - 0.5) * 1.5;
              float band = exp(-pow(abs(wave + 0.55 + fi * 0.32) * 5.5, 1.4));
              float rays = 0.45 + 0.8 * texture2D(tNoise, vec2(p.x * 0.42 + fi * 0.3, uTime * 0.004)).g;
              c += mix(vec3(0.05, 0.75, 0.42), vec3(0.32, 0.18, 0.75), smoothstep(0.15, 0.7, up)) * band * rays * smoothstep(0.03, 0.3, up) * (1.0 - smoothstep(0.65, 1.0, up)) * uAurora * 0.62;
            }
          }
          if (uCloud > 0.0 && d.y > 0.004) {
            // High streaks of ice cloud, and a broken deck of heaped cloud under them, lit from the side the sun is on.
            vec2 p = d.xz / (d.y + 0.11);
            vec2 q = vec2(p.x * 0.86 + p.y * 0.5, -p.x * 0.5 + p.y * 0.86);
            float hi = cloud(vec2(q.x * 0.055, q.y * 0.19) + uTime * 0.00025);
            vec2 at = p * 0.105 + 0.7 + uTime * 0.0004;
            vec2 toSun = normalize(uDisc.xz / (uDisc.y + 0.11) - p) * 0.035;
            float lo = cloud(at);
            float shade = cloud(at + toSun);
            float a = smoothstep(0.62 - uCloud * 0.3, 0.86 - uCloud * 0.18, hi) * 0.42 * smoothstep(0.02, 0.2, up);
            float edge = 0.66 - uCloud * 0.3;
            float b = smoothstep(edge, edge + 0.13, lo) * 0.92 * smoothstep(0.0, 0.05, up);
            float s6 = pow(s, 6.0);
            float face = clamp(0.5 + (lo - shade) * 5.5, 0.0, 1.0) * (1.0 - smoothstep(edge + 0.05, edge + 0.3, lo) * 0.55);
            vec3 dark = mix(uMid, uTop, 0.35) * 0.80 + uLow * 0.10 + uGlow * s6 * 0.12;
            vec3 lit = uSunCol * (0.17 + 0.16 * s6) + uLow * 0.42 + uGlow * s6 * 0.35;
            c = mix(c, mix(dark, lit, 0.55), a);
            c = mix(c, mix(dark, lit, face), b);
          }
          c += uSunCol * (pow(s, 5200.0) * 4.0 + pow(s, 700.0) * 1.7 + pow(s, 120.0) * 0.16);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
  }

  set(m: Mood) {
    this.mat.uniforms['uCloud']!.value = m.cloud;
    this.mat.uniforms['uStars']!.value = m.stars;
    this.mat.uniforms['uAurora']!.value = m.aurora;
  }

  update(camera: THREE.PerspectiveCamera) {
    (this.mat.uniforms['uInv']!.value as THREE.Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
