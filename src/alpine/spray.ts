import * as THREE from 'three';
import { AIR_GLSL, type Air } from './light';

/** Thrown snow. Soft lit puffs from a flipbook, and hard little clumps, in one draw. */
export class Spray {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private a: THREE.InstancedBufferAttribute; // xyz, size
  private b: THREE.InstancedBufferAttribute; // age 0..1, alpha, turn, kind
  private v: Float32Array;
  private s: Float32Array; // left, life, size, grow, drag, fall, alpha, turn
  private kind: Uint8Array;
  private next = 0;
  readonly material: THREE.ShaderMaterial;
  /** Share of what is asked for that is really thrown. */
  density = 1;
  alive = 0;

  constructor(private count: number, air: Air, puff: THREE.Texture, grain: THREE.Texture) {
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.v = new Float32Array(count * 3);
    this.s = new Float32Array(count * 8);
    this.kind = new Uint8Array(count);
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 2, 1, 3]);
    this.geo.setAttribute('pa', this.a);
    this.geo.setAttribute('pb', this.b);
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...air, tPuff: { value: puff }, tGrain: { value: grain }, uSunny: { value: 1 }, uRider: { value: new THREE.Vector3(0, -1e4, 0) } },
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 pa; attribute vec4 pb;
        uniform vec3 uSun, uRider;
        varying vec2 vUv; varying float vA, vK; varying vec3 vL, vP;
        void main(){
          vec4 mv = viewMatrix * vec4(pa.xyz, 1.0);
          float c = cos(pb.z), s = sin(pb.z);
          vec2 q = mat2(c, s, -s, c) * position.xy;
          float size = pa.w;
          mv.xy += q * size;
          gl_Position = projectionMatrix * mv;
          // Judge depth from the front of the puff, so the slope never slices it in a straight line.
          vec4 f = projectionMatrix * vec4(mv.xy, min(mv.z + size * 0.55, -0.25), 1.0);
          gl_Position.z = f.z / f.w * gl_Position.w;
          vK = pb.w;
          float frame = pb.w < 0.5 ? floor(pb.x * 15.99) : floor(fract(pb.z * 7.3) * 15.99);
          vUv = (vec2(mod(frame, 4.0), 3.0 - floor(frame / 4.0)) + position.xy * 0.5 + 0.5) * 0.25;
          vA = pb.y * smoothstep(0.4, 2.2, -mv.z);
          // Powder hangs behind and beside the rider, never between them and the camera.
          vec3 ray = uRider - cameraPosition;
          float along = clamp(dot(pa.xyz - cameraPosition, ray) / max(dot(ray, ray), 0.01), 0.0, 1.0);
          float wide = distance(pa.xyz, cameraPosition + ray * along);
          vA *= mix(1.0, smoothstep(0.35, 1.5, wide), step(0.5, 1.0 - pb.w) * step(along, 0.97));
          vec3 l = (viewMatrix * vec4(uSun, 0.0)).xyz;
          vL = vec3(vec2(c * l.x + s * l.y, -s * l.x + c * l.y), l.z);
          vP = pa.xyz;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tPuff, tGrain; uniform float uSunny;
        varying vec2 vUv; varying float vA, vK; varying vec3 vL, vP;
        ${AIR_GLSL}
        void main(){
          vec4 t = vK < 0.5 ? texture2D(tPuff, vUv) : texture2D(tGrain, vUv);
          float a = t.a * vA;
          if (a < 0.004) discard;
          // The sheet holds three lightings. Blend them for where the sun really is.
          float side = vL.x < 0.0 ? t.r : 1.0 - t.r * 0.85;
          float up = vL.y > 0.0 ? t.g : 1.0 - t.g * 0.85;
          float back = max(-vL.z, 0.0), front = max(vL.z, 0.0);
          float lit = side * abs(vL.x) * 0.8 + up * abs(vL.y) * 0.9 + t.b * back * back * 1.15 + front * 0.62;
          vec3 white = mix(uSunCol, vec3(dot(uSunCol, vec3(0.3, 0.6, 0.1))), 0.42);
          // Deep in a big cloud there is less of everything, and what is left is blue.
          float deep = vK < 0.5 ? vK * 2.0 : 0.0;
          vec3 c = white * lit * 0.86 * uSunny * (1.0 - deep * 0.85) + (uAmb * 0.95 + uBounce * 0.4) * (0.72 + 0.28 * t.g) * (1.0 - deep * 0.5);
          gl_FragColor = vec4(c * a, a);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100;
  }

  /** `kind` 0 a puff, 1 clumps. Up to 0.45 is a puff in the shade of the cloud it is part of. `fall` is how hard it drops, `drag` how fast it stops. */
  throw(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, grow: number, drag: number, fall: number, kind = 0) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.a.setXYZW(i, x, y, z, size);
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    this.s.set([life, life, size, grow, drag, fall, alpha, (Math.random() - 0.5) * 1.6], i * 8);
    this.b.setXYZW(i, 0, 0, Math.random() * 6.28, kind);
    this.kind[i] = kind;
  }

  burst(x: number, y: number, z: number, n: number, power: number, size: number, cx = 0, cy = 0, cz = 0) {
    for (let i = 0; i < n * 0.55 * this.density; i++) {
      const a = Math.random() * 6.283;
      const r = Math.sqrt(Math.random()) * power;
      const clump = Math.random() < 0.6;
      this.throw(x + Math.cos(a) * 0.4, y + Math.random() * 0.3, z + Math.sin(a) * 0.4, Math.cos(a) * r + cx, (0.25 + Math.random() * 0.9) * power * 0.62 + cy, Math.sin(a) * r + cz, clump ? size * 0.3 : size * (0.5 + Math.random() * 0.7), 0.5 + Math.random() * 0.8, clump ? 0.9 : 0.3, clump ? 0.4 : 2.4, clump ? 0.5 : 2.2, clump ? 9 : 2.6, clump ? 1 : 0);
    }
  }

  clear() {
    for (let i = 0; i < this.count; i++) this.s[i * 8] = 0;
  }

  update(dt: number) {
    const { s, v } = this;
    const pa = this.a.array as Float32Array;
    const pb = this.b.array as Float32Array;
    let live = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * 8;
      let left = s[o]!;
      if (left <= 0) {
        if (pa[i * 4 + 3] !== 0) pa[i * 4 + 3] = pb[i * 4 + 1] = 0;
        continue;
      }
      live++;
      left = s[o] = left - dt;
      const k = Math.exp(-s[o + 4]! * dt);
      const j = i * 3;
      v[j] = v[j]! * k;
      v[j + 1] = v[j + 1]! * k - s[o + 5]! * dt;
      v[j + 2] = v[j + 2]! * k;
      const q = i * 4;
      pa[q] = pa[q]! + v[j]! * dt;
      pa[q + 1] = pa[q + 1]! + v[j + 1]! * dt;
      pa[q + 2] = pa[q + 2]! + v[j + 2]! * dt;
      const age = Math.min(1, 1 - left / s[o + 1]!);
      pa[q + 3] = left <= 0 ? 0 : s[o + 2]! * (1 + s[o + 3]! * Math.sqrt(age));
      pb[q] = Math.min(0.999, age);
      pb[q + 1] = s[o + 6]! * Math.min(1, age * 14) * (1 - age) ** 1.3;
      pb[q + 2] = pb[q + 2]! + s[o + 7]! * dt;
    }
    this.alive = live;
    this.mesh.visible = live > 0;
    this.a.needsUpdate = this.b.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

/** Snow in the air around the camera: a glitter of ice on clear days, thick streaks in a storm. */
export class Flakes {
  readonly mesh: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private geo = new THREE.BufferGeometry();

  constructor(private count: number, air: Air) {
    const p = new Float32Array(count * 3);
    for (let i = 0; i < p.length; i++) p[i] = Math.random();
    this.geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...air, uFall: { value: 0 }, uScale: { value: 600 }, uDrift: { value: new THREE.Vector3() } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime, uFall, uScale; uniform vec3 uDrift, uSun; varying float vA; varying float vG;
        void main(){
          float box = mix(26.0, 34.0, uFall);
          vec3 p = position * box + uDrift * (0.7 + 0.6 * fract(position.x * 91.7));
          p += vec3(sin(uTime * 0.9 + position.y * 40.0), 0.0, cos(uTime * 0.7 + position.x * 40.0)) * 0.35;
          p = mod(p - cameraPosition, box) - box * 0.5 + cameraPosition;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          float seed = fract(position.x * 517.3);
          gl_PointSize = clamp(uScale * mix(0.010, 0.030, uFall) * (0.5 + seed) / max(d, 0.3), 1.0, 14.0);
          vec3 v = normalize(p - cameraPosition);
          float toward = pow(max(dot(v, uSun), 0.0), 3.0);
          float glint = pow(max(sin(uTime * (3.0 + seed * 5.0) + seed * 60.0), 0.0), 12.0);
          vG = toward;
          vA = mix(glint * (0.12 + toward * 0.9), 0.75, uFall) * smoothstep(0.6, 2.5, d) * (1.0 - smoothstep(box * 0.32, box * 0.5, d));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunCol, uAmb; uniform float uFall; varying float vA, vG;
        void main(){
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.12, r) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uSunCol * (0.35 + vG * 0.6) + uAmb * 0.9, a);
        }`,
    });
    this.mesh = new THREE.Points(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 110;
  }

  private drift = new THREE.Vector3();

  update(dt: number, falling: number, height: number, fov: number) {
    this.drift.x += dt * (0.5 + falling * 5);
    this.drift.y -= dt * (0.25 + falling * 2.6);
    this.drift.z += dt * (0.2 + falling * 2);
    (this.mat.uniforms['uDrift']!.value as THREE.Vector3).copy(this.drift);
    this.mat.uniforms['uFall']!.value = falling;
    this.mat.uniforms['uScale']!.value = height / (2 * Math.tan((fov * Math.PI) / 360));
    this.geo.setDrawRange(0, Math.round(this.count * (0.25 + falling * 0.75)));
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** Banks of cloud lying in the valleys. */
export class Banks {
  readonly mesh: THREE.InstancedMesh;
  private mat: THREE.ShaderMaterial;

  constructor(places: { x: number; y: number; z: number; w: number; h: number; k: number }[], air: Air, cloud: THREE.Texture) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...air, tCloud: { value: cloud } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform vec3 uSun; uniform float uTime; varying vec2 vUv; varying vec3 vP, vL; varying float vA;
        void main(){
          vec3 at = instanceMatrix[3].xyz; float w = instanceMatrix[0][0], h = instanceMatrix[1][1], k = instanceMatrix[2][2];
          at.x += sin(uTime * 0.01 + k * 2.0) * 60.0 + uTime * 0.6;
          vec3 to = cameraPosition - at; float d = length(to);
          vec3 r = normalize(vec3(to.z, 0.0, -to.x));
          vP = at + r * position.x * w + vec3(0.0, position.y * h, 0.0);
          vUv = (vec2(mod(k, 4.0), floor(mod(k, 8.0) / 4.0)) + position.xy + 0.5) * vec2(0.25, 0.5);
          vA = smoothstep(w * 0.35, w * 1.1, d);
          vL = vec3(dot(uSun, r), uSun.y, dot(uSun, normalize(vec3(to.x, 0.0, to.z))));
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float; uniform sampler2D tCloud; varying vec2 vUv; varying vec3 vP, vL; varying float vA;
        ${AIR_GLSL}
        void main(){
          vec4 t = texture2D(tCloud, vUv);
          float a = t.a * vA * 0.72; if (a < 0.005) discard;
          float side = vL.x < 0.0 ? t.r : 1.0 - t.r * 0.8;
          float lit = side * abs(vL.x) * 0.7 + t.g * vL.y * 0.8 + t.b * max(-vL.z, 0.0) * 0.8 + max(vL.z, 0.0) * 0.6;
          vec3 c = uSunCol * lit * 0.52 + mix(uMid, uLow, 0.4) * 0.72;
          gl_FragColor = vec4(air(c, vP), a);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.mat, places.length);
    const m = new THREE.Matrix4();
    places.forEach((p, i) => this.mesh.setMatrixAt(i, m.makeScale(p.w, p.h, p.k).setPosition(p.x, p.y, p.z)));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
