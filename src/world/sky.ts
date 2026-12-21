import * as THREE from 'three';
import { Build, wobble } from './build';
import { blankTexture } from './realism';

export const SUN_DIR = new THREE.Vector3(-0.62, 0.36, -1).normalize();

export interface SkyUniforms {
  [name: string]: THREE.IUniform;
  sun: { value: THREE.Vector3 };
  haze: { value: THREE.Color };
  mid: { value: THREE.Color };
  top: { value: THREE.Color };
  glow: { value: THREE.Color };
  snow: { value: THREE.Color };
  rock: { value: THREE.Color };
  aurora: { value: number };
  embers: { value: number };
  time: { value: number };
  tRock: { value: THREE.Texture };
}

export const skyUniforms = (): SkyUniforms => ({
  sun: { value: SUN_DIR },
  haze: { value: new THREE.Color() },
  mid: { value: new THREE.Color() },
  top: { value: new THREE.Color() },
  glow: { value: new THREE.Color() },
  snow: { value: new THREE.Color() },
  rock: { value: new THREE.Color() },
  aurora: { value: 0 },
  embers: { value: 0 },
  time: { value: 0 },
  tRock: { value: blankTexture() as THREE.Texture },
});

export function skyMesh(uniforms: SkyUniforms, phone: boolean): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms,
      defines: { OCTAVES: phone ? 3 : 5 },
      vertexShader: `varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 d;
        uniform vec3 sun, haze, mid, top, glow;
        uniform float aurora, embers, time;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCTAVES; i++){ s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
        // A soft bump. Squared by hand: pow() of a negative number is NaN on the GPU.
        float bell(float x){ return exp(-x * x); }

        void main(){
          vec3 v = normalize(d);
          float h = max(v.y, 0.0);
          float a = max(dot(v, sun), 0.0);
          // Clear alpine sky: it leaves the pale horizon quickly and turns a deep, clean blue, as in Steep.
          vec3 c = mix(haze, mid, smoothstep(0.0, 0.25, h));
          c = mix(c, top, smoothstep(0.18, 0.85, h));
          vec3 sunCol = mix(vec3(1.0, 0.66, 0.36), vec3(0.6, 0.78, 1.0), aurora);

          // The last of the sunset burns along the horizon under the northern lights.
          float west = max(dot(normalize(v.xz + vec2(1e-5)), normalize(sun.xz)), 0.0);
          c = mix(c, mix(vec3(0.72, 0.16, 0.34), vec3(1.0, 0.42, 0.14), exp(-h * 14.0)), aurora * exp(-h * 6.5) * (0.12 + 0.75 * west * west));

          // Stars sit behind everything else.
          if (aurora > 0.01) {
            vec2 g = v.xz / (0.25 + abs(v.y)) * 70.0;
            float s = hash(floor(g));
            float tw = 0.6 + 0.4 * sin(time * 2.0 + s * 90.0);
            float dot_ = smoothstep(0.35, 0.0, length(fract(g) - 0.5));
            c += vec3(0.8, 0.9, 1.0) * step(0.972, s) * dot_ * tw * aurora * smoothstep(0.02, 0.25, v.y) * 1.6;
          }

          // Cold clear air brightens into a pale band just above the horizon.
          c += mix(haze, vec3(1.0), 0.4) * exp(-h * 28.0) * 0.12 * (1.0 - aurora);

          // Ice crystals in the high air: a faint ring 22 degrees around the sun, red on the inside edge,
          // and two sun dogs either side of it at the sun's own height.
          float ang = acos(clamp(dot(v, sun), -1.0, 1.0));
          vec3 halo = vec3(bell((ang - 0.376) / 0.011), bell((ang - 0.385) / 0.013), bell((ang - 0.395) / 0.016));
          float dogs = bell((v.y - sun.y) / 0.018) * bell((ang - 0.4) / 0.022);
          vec3 dogCol = vec3(1.0, 0.82, 0.62) + 0.35 * vec3(bell((ang - 0.39) / 0.01), 0.0, -bell((ang - 0.42) / 0.012));
          float crystals = (1.0 - aurora) * (1.0 - embers * 0.7) * smoothstep(-0.05, 0.05, v.y);
          c += (halo * vec3(1.0, 0.95, 0.9) * 0.13 + dogCol * dogs * 0.55) * crystals;

          // A low sun fills a wide part of the sky with warm, creamy light.
          c += sunCol * pow(a, 3.0) * 0.2 * (1.0 - aurora);
          c += sunCol * (pow(a, 7.0) * 0.35 + pow(a, 60.0) * 0.5);
          c += mix(vec3(1.0, 0.93, 0.8), vec3(0.85, 0.93, 1.0), aurora) * smoothstep(0.9985, 0.9994, a) * 7.0;

          if (v.y > 0.015) {
            vec2 p = v.xz / (v.y + 0.16);
            float f = fbm(p * 1.25 + vec2(time * 0.012, 0.0));
            float w = fbm(p * 2.6 - vec2(0.0, time * 0.02) + f * 1.7);
            float cloud = smoothstep(0.5, 0.82, f * 0.65 + w * 0.45) * smoothstep(0.015, 0.16, v.y);
            float thick = smoothstep(0.55, 0.95, f * 0.6 + w * 0.5);
            vec3 lit = mix(vec3(1.05) * mix(haze, vec3(1.0), 0.55), haze * 0.75 + mid * 0.25, thick);
            lit += sunCol * pow(a, 5.0) * 0.7;
            // Thin edges of cloud near the sun light up silver.
            lit += sunCol * (1.0 - thick) * pow(a, 3.0) * 0.9 * (1.0 - aurora);
            lit = mix(lit, mix(top * 2.2, glow * 0.7, 0.25 + 0.5 * (1.0 - h)), max(embers * 0.75, aurora * 0.85));
            c = mix(c, lit, cloud * mix(0.74, 0.3, aurora));

            // Curtains of light, folded by two slow waves.
            if (aurora > 0.01) {
              vec3 curtain = vec3(0.0);
              for (int i = 0; i < 3; i++) {
                float k = float(i);
                float x = p.x * 0.55 + sin(p.y * 0.55 + time * 0.11 + k * 2.1) * 0.85 + sin(p.y * 1.7 - time * 0.17 + k) * 0.22 + k * 1.25 - 1.2;
                float band = exp(-abs(x) * 5.5) + exp(-x * x * 1.4) * 0.22;
                float rays = 0.45 + 0.55 * noise(vec2(p.y * 7.0 + x * 2.0 + k * 9.0, time * 0.6 + k));
                curtain += mix(vec3(0.12, 1.0, 0.55), vec3(0.55, 0.2, 1.0), clamp(h * 1.5 + k * 0.16 - 0.1, 0.0, 1.0)) * band * rays;
              }
              c += curtain * aurora * 1.35 * smoothstep(0.04, 0.22, v.y);
            }
          }
          c += glow * embers * (exp(-h * 9.0) * 0.5 + 0.12 * fbm(v.xz * 5.0 + time * 0.05) * exp(-h * 3.0));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.renderOrder = 50;
  mesh.frustumCulled = false;
  return mesh;
}

/** A ring of snow-capped peaks, lit by the sun and sinking into the haze. Follows the camera. */
export function mountainRing(uniforms: SkyUniforms): THREE.Mesh {
  const b = new Build();
  const white = new THREE.Color(1, 1, 1);
  const steps = 220;
  const bands = 8;
  // Three ranges, each further and taller, fading into the air one behind another.
  for (const [radius, depth, peak, seed] of [[835, 45, 330, 11], [700, 110, 235, 5], [540, 110, 135, 0]] as const) {
    const point = (i: number, k: number) => {
      const t = ((i % steps) / steps) * Math.PI * 2;
      const u = k / bands;
      const x = Math.cos(t) * 5;
      const z = Math.sin(t) * 5;
      const ridge = 1 - Math.abs(wobble(x * 1.3 + seed, u * 1.2, z * 1.3 + seed));
      const jag = 1 - Math.abs(wobble(x * 4 + seed, u * 3, z * 4));
      // Fine teeth along the ridgeline: spires and notches, not rounded hills.
      const teeth = 1 - Math.abs(wobble(x * 9.5 + seed * 3, u * 5, z * 9.5));
      const tall = peak * (0.2 + 0.95 * Math.pow(Math.max(0, ridge), 2.1) + 0.4 * Math.pow(jag, 1.5) + 0.2 * teeth * u);
      // The slope keeps climbing behind the rider, so the range is taller there.
      const behind = Math.max(0, Math.sin(t)) * 110;
      const r = radius + u * depth + wobble(x * 5, u * 7, z * 5) * 9;
      const y = -210 + (tall + 210 + behind) * Math.pow(u, 0.72) + wobble(x * 7, u * 9 + seed, z * 7) * 9 * u;
      return new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r);
    };
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < bands; k++) {
        const p00 = point(i, k);
        const p10 = point(i + 1, k);
        const p01 = point(i, k + 1);
        const p11 = point(i + 1, k + 1);
        b.tri(p00, p10, p01, white);
        b.tri(p10, p11, p01, white);
      }
    }
  }
  const mesh = new THREE.Mesh(
    b.geometry(),
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms,
      vertexShader: `varying vec3 n; varying vec3 w; void main(){ n = normal; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 n; varying vec3 w;
        uniform vec3 sun, haze, mid, snow, rock, glow; uniform float aurora, embers; uniform sampler2D tRock;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        // Height of the weathered surface: ribs running down the slope, broken by finer rock.
        float relief(vec2 p){
          float warp = noise(p * vec2(0.02, 0.03)) * 5.0;
          float ribs = abs(noise(vec2(p.x * 0.055 + warp * 0.35, p.y * 0.014)) * 2.0 - 1.0);
          float fine = abs(noise(vec2(p.x * 0.16 + warp, p.y * 0.05)) * 2.0 - 1.0);
          float stone = dot(texture2D(tRock, p * 0.0052).rgb, vec3(1.1)) * 0.7 + dot(texture2D(tRock, p * 0.021).rgb, vec3(0.9)) * 0.6;
          return ribs * 0.45 + fine * 0.15 + stone;
        }
        void main(){
          vec3 m = normalize(n);
          if (dot(m, w) > 0.0) m = -m;
          float round_ = length(w.xz);
          vec2 p = vec2(atan(w.z, w.x) * round_, w.y);
          float r0 = relief(p);
          vec2 bump = vec2(relief(p + vec2(3.0, 0.0)) - r0, relief(p + vec2(0.0, 3.0)) - r0);
          vec3 along = normalize(vec3(-w.z, 0.0, w.x));
          m = normalize(m - (along * bump.x + vec3(0.0, 1.0, 0.0) * bump.y) * 1.5);
          float cap = smoothstep(-35.0, 55.0, w.y + m.y * 80.0 - 45.0);
          // Snow slides off the steep faces, so ridges show bare rock.
          cap *= mix(0.35, 1.0, smoothstep(0.22, 0.5, abs(m.y)));
          // Ribs stand clear of the snow, gullies hold it.
          cap = clamp(cap - smoothstep(0.42, 0.75, r0) * 0.75 + (0.35 - r0) * 0.4, 0.0, 1.0);
          vec3 c = mix(rock * (0.75 + 0.5 * r0), snow, cap);
          float lit = max(dot(m, sun), 0.0);
          vec3 warm = mix(vec3(1.25, 0.92, 0.7), vec3(0.4, 0.6, 1.0), aurora);
          c *= mid * 0.62 + 0.1 + warm * lit * 0.85;
          // Snow in shade on the far faces turns sky blue; faces turned to the sun catch a warm glow.
          c = mix(c, c * vec3(0.86, 0.96, 1.12), (1.0 - smoothstep(0.0, 0.35, lit)) * cap * 0.6);
          c += warm * snow * pow(lit, 4.0) * cap * 0.3 * (1.0 - aurora);
          c += glow * embers * smoothstep(0.35, 0.0, abs(m.y)) * 0.06;
          // Distance haze, thick in the valley and thin at the summits.
          float far = length(w.xz);
          float mist = mix(0.94, 0.34, smoothstep(-110.0, 120.0, w.y)) + (far - 540.0) * 0.0009;
          // The air between here and there glows warm toward the sun and cools away from it, like the fog nearby.
          float toward = pow(max(dot(normalize(w), sun), 0.0), 4.0);
          vec3 air = mix(haze * vec3(0.94, 0.98, 1.05), haze * vec3(1.05, 1.0, 0.92) + warm * 0.16 * (1.0 - aurora), toward);
          c = mix(c, air, clamp(mist, 0.0, 1.0));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 40;
  return mesh;
}

/**
 * Banks of mist lying in the valleys between the ranges, the thing that gives a big mountain its depth. Each is an
 * open ring around the camera, drawn after the ground so hills in front still hide it. Lit warm toward the sun.
 */
export function mistRings(uniforms: SkyUniforms, phone: boolean): THREE.Group {
  const group = new THREE.Group();
  // The furthest bank is the thickest: a sea of cloud the far peaks rise out of.
  const rings: [radius: number, bottom: number, top: number, seed: number, thick: number][] = phone
    ? [[470, -230, -30, 1, 0.6], [690, -230, 10, 4, 0.85]]
    : [[455, -230, -40, 1, 0.55], [615, -230, -5, 4, 0.7], [790, -230, 30, 7, 0.88]];
  for (const [radius, bottom, top, seed, thick] of rings) {
    const geo = new THREE.CylinderGeometry(radius, radius, top - bottom, phone ? 64 : 110, 1, true);
    geo.translate(0, (top + bottom) / 2, 0);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { ...uniforms, seed: { value: seed }, bottom: { value: bottom }, top: { value: top }, thick: { value: thick } },
        defines: { OCTAVES: 3 },
        vertexShader: `varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 w;
          uniform vec3 sun, haze, mid; uniform float aurora, embers, time, seed, bottom, top, thick;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
          float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCTAVES; i++){ s += a * noise(p); p = p * 2.07 + 13.0; a *= 0.5; } return s; }
          void main(){
            vec3 dir = normalize(w);
            // Two flat projections blended by direction, so the ring has no seam.
            vec2 drift = vec2(time * 0.9, 0.0);
            vec2 pa = vec2(w.x + drift.x, w.y * 2.2) * 0.011 + seed;
            vec2 pb = vec2(w.z - drift.x, w.y * 2.2) * 0.011 - seed;
            float wa = abs(dir.x) / (abs(dir.x) + abs(dir.z) + 1e-4);
            float n = mix(fbm(pb), fbm(pa), wa);
            float h = (w.y - bottom) / (top - bottom);
            // Thick and flat-topped low down, wisps higher up.
            float body = smoothstep(0.0, 0.18, h) * (1.0 - smoothstep(0.35 + n * 0.45, 0.95, h));
            float a = body * smoothstep(0.26, 0.7, n) * thick;
            if (a < 0.004) discard;
            float toward = max(dot(dir, sun), 0.0);
            vec3 warm = mix(vec3(1.25, 0.95, 0.72), vec3(0.45, 0.6, 1.0), aurora);
            vec3 c = mix(haze * vec3(0.96, 0.99, 1.05), haze * vec3(1.06, 1.01, 0.94) + warm * 0.12 * (1.0 - aurora), pow(toward, 3.0));
            // The top of each bank catches the light, the underside sits in shade.
            c *= 0.9 + 0.2 * h;
            gl_FragColor = vec4(c, a);
          }`,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 45;
    group.add(mesh);
  }
  return group;
}
