import * as THREE from 'three';
import { SUN_DIR } from './World';

const STREAKS = 80;
const BOX = 40;
const TRAIL_POINTS = 110;

/** Soft lit powder. One pool for every spray, plume, burst and cloud in the game. */
export class Powder {
  readonly mesh: THREE.Points;
  private pos: THREE.BufferAttribute;
  private look: THREE.BufferAttribute; // size, alpha
  private vel: Float32Array;
  private life: Float32Array; // remaining, total
  private shape: Float32Array; // start size, growth, drag
  private next = 0;
  private scale = { value: 600 };
  /** Share of requested particles actually spawned. Phones use less. */
  density = 1;

  constructor(private count: number) {
    this.pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.look = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count * 2);
    this.shape = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('look', this.look);
    this.mesh = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { scale: this.scale, sun: { value: SUN_DIR } },
        vertexShader: `
          attribute vec2 look; uniform float scale; varying float a; varying float seed; varying vec3 toSun;
          uniform vec3 sun;
          void main(){
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = min(look.x * scale / max(0.1, -mv.z), 240.0);
            // Judge its depth from the front of the puff, so the slope behind never slices it off in a straight line.
            vec4 front = projectionMatrix * vec4(mv.xy, min(mv.z + look.x * 0.6, -0.2), 1.0);
            gl_Position.z = front.z / front.w * gl_Position.w;
            // Fade out right in front of the lens instead of slapping the camera.
            a = look.y * smoothstep(0.6, 3.0, -mv.z);
            seed = fract(sin(dot(position.xz, vec2(12.9, 78.2))) * 43758.5);
            toSun = (viewMatrix * vec4(sun, 0.0)).xyz;
          }`,
        fragmentShader: `
          varying float a; varying float seed; varying vec3 toSun;
          float n(vec2 p){ return fract(sin(dot(floor(p), vec2(41.3, 289.1))) * 43758.5); }
          float s(vec2 p){ vec2 f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(n(p),n(p+vec2(1,0)),f.x), mix(n(p+vec2(0,1)),n(p+vec2(1,1)),f.x), f.y); }
          void main(){
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float r = length(p);
            float puff = s(p * 2.6 + 40.0) * 0.6 + s(p * 6.0 + 20.0) * 0.4;
            float m = smoothstep(1.0, 0.15, r + (puff - 0.5) * 0.7);
            if (m * a < 0.01) discard;
            float lit = clamp(dot(normalize(vec3(p.x, -p.y, 0.7)), normalize(toSun)) * 0.5 + 0.5, 0.0, 1.0);
            vec3 c = mix(vec3(0.56, 0.68, 0.9), vec3(1.15, 1.08, 1.0), lit);
            // Powder thrown up against the sun glows from behind, brightest where the cloud is thin.
            float back = pow(clamp(-normalize(toSun).z, 0.0, 1.0), 5.0);
            c += vec3(1.0, 0.86, 0.66) * back * (0.25 + 0.35 * (1.0 - m));
            gl_FragColor = vec4(c, m * a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  resize(height: number, fov: number) {
    this.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha = 0.8, grow = 2, drag = 1.5) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.pos.setXYZ(i, x, y, z);
    this.vel.set([vx, vy, vz], i * 3);
    this.life.set([life, life], i * 2);
    this.shape.set([size, grow, drag], i * 3);
    this.look.setXY(i, size, alpha);
  }

  /** `count` puffs thrown out from a point. */
  burst(at: THREE.Vector3, count: number, power: number, size: number, carry?: THREE.Vector3) {
    for (let i = 0; i < count * this.density; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * power;
      this.spawn(
        at.x + Math.cos(a) * 0.3,
        at.y + Math.random() * 0.4,
        at.z + Math.sin(a) * 0.3,
        Math.cos(a) * r + (carry?.x ?? 0),
        (0.3 + Math.random()) * power * 0.6 + (carry?.y ?? 0),
        Math.sin(a) * r + (carry?.z ?? 0),
        size * (0.5 + Math.random()),
        0.5 + Math.random() * 0.8,
        0.75,
      );
    }
  }

  clear() {
    this.life.fill(0);
  }

  update(dt: number) {
    for (let i = 0; i < this.count; i++) {
      const left = this.life[i * 2]!;
      if (left <= 0) {
        this.look.setXY(i, 0, 0);
        continue;
      }
      const t = left - dt;
      this.life[i * 2] = t;
      const k = Math.exp(-this.shape[i * 3 + 2]! * dt);
      this.vel[i * 3]! *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1]! * k - 5 * dt;
      this.vel[i * 3 + 2]! *= k;
      this.pos.setXYZ(
        i,
        this.pos.getX(i) + this.vel[i * 3]! * dt,
        this.pos.getY(i) + this.vel[i * 3 + 1]! * dt,
        this.pos.getZ(i) + this.vel[i * 3 + 2]! * dt,
      );
      const age = 1 - t / this.life[i * 2 + 1]!;
      this.look.setXY(i, this.shape[i * 3]! * (1 + age * this.shape[i * 3 + 1]!), Math.min(1, age * 12) * (1 - age) * (1 - age) * 0.85);
    }
    this.pos.needsUpdate = this.look.needsUpdate = true;
  }
}

/**
 * Diamond dust: tiny ice crystals hanging in cold sunlit air. They glint as you pass, mostly when you look toward the
 * sun. Everything moves on the GPU, so a frame costs one uniform update whatever the count.
 */
export class DiamondDust {
  readonly mesh: THREE.Points;
  private uniforms: {
    eye: { value: THREE.Vector3 };
    time: { value: number };
    scale: { value: number };
    strength: { value: number };
    tint: { value: THREE.Color };
    sun: { value: THREE.Vector3 };
  };

  constructor(count: number) {
    const seeds = new Float32Array(count * 4).map(() => Math.random());
    const geo = new THREE.BufferGeometry();
    // Positions are worked out in the shader. This attribute only satisfies three.js.
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    this.uniforms = {
      eye: { value: new THREE.Vector3() },
      time: { value: 0 },
      scale: { value: 600 },
      strength: { value: 1 },
      tint: { value: new THREE.Color(1, 1, 1) },
      sun: { value: SUN_DIR },
    };
    this.mesh = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: this.uniforms,
        vertexShader: `
          attribute vec4 seed;
          uniform vec3 eye; uniform vec3 sun; uniform float time; uniform float scale;
          varying float glint; varying float fade;
          const float BOX = 34.0;
          void main(){
            vec3 p = seed.xyz * BOX + vec3(sin(time * 0.31 + seed.w * 6.28) * 0.7, -time * 0.32, cos(time * 0.23 + seed.w * 9.1) * 0.7);
            p = eye + mod(p - eye + BOX * 0.5, BOX) - BOX * 0.5;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float d = max(-mv.z, 0.1);
            float toward = max(dot(normalize(p - eye + vec3(0.0, 1e-3, 0.0)), sun), 0.0);
            // Each crystal is a flat plate that flashes when it tilts just right.
            float flash = pow(0.5 + 0.5 * sin(time * (2.5 + seed.w * 4.0) + seed.w * 40.0), 10.0);
            glint = (0.35 + 2.6 * pow(toward, 2.0)) * (0.35 + flash * 1.3);
            fade = smoothstep(0.8, 3.0, d) * (1.0 - smoothstep(BOX * 0.3, BOX * 0.5, d));
            gl_PointSize = clamp(scale * 0.09 / d, 1.5, 9.0) * (1.0 + flash);
          }`,
        fragmentShader: `
          uniform float strength; uniform vec3 tint;
          varying float glint; varying float fade;
          void main(){
            vec2 q = gl_PointCoord * 2.0 - 1.0;
            float r = dot(q, q);
            float core = max(0.0, 1.0 - r);
            float star = max(0.0, 1.0 - abs(q.x * q.y) * 30.0) * max(0.0, 1.0 - sqrt(r));
            float m = max(core * core, star * 0.7);
            float a = m * glint * fade * strength;
            if (a < 0.004) discard;
            gl_FragColor = vec4(tint * a, a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  resize(height: number, fov: number) {
    this.uniforms.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }

  update(eye: THREE.Vector3, time: number, sun: THREE.Color, strength: number) {
    this.uniforms.eye.value.copy(eye);
    this.uniforms.time.value = time;
    // Light the crystals with the sun, never brighter than white on its own.
    const m = Math.max(sun.r, sun.g, sun.b, 1e-3);
    this.uniforms.tint.value.setRGB(sun.r / m, sun.g / m, sun.b / m);
    this.uniforms.strength.value = strength;
    this.mesh.visible = strength > 0.01;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Falling snow that stretches into streaks as you speed up. */
export class Snowfall {
  readonly mesh: THREE.LineSegments;
  private seeds = new Float32Array(STREAKS * 3).map(() => Math.random() * BOX);

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    this.mesh = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, fog: false }),
    );
    this.mesh.frustumCulled = false;
  }

  update(time: number, eye: THREE.Vector3, vel: { vx: number; vy: number; vz: number }, stretch: number, rush = 0) {
    (this.mesh.material as THREE.LineBasicMaterial).opacity = 0.2 + rush * 0.18;
    const line = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const wrap = (v: number, c: number) => c + ((((v - c + BOX / 2) % BOX) + BOX) % BOX) - BOX / 2;
    for (let i = 0; i < STREAKS; i++) {
      const x = wrap(this.seeds[i * 3]! + Math.sin(time + i) * 0.5, eye.x);
      const y = wrap(this.seeds[i * 3 + 1]! - time * 2.5, eye.y);
      const z = wrap(this.seeds[i * 3 + 2]!, eye.z);
      line.setXYZ(i * 2, x, y, z);
      line.setXYZ(i * 2 + 1, x + vel.vx * stretch, y + vel.vy * stretch + 0.05, z + vel.vz * stretch);
    }
    line.needsUpdate = true;
  }
}

const RUSH = 72;

/**
 * Glints of snow crystal lying on the surface, smeared into short streaks along the line of travel. They sit still on
 * the ground, so at speed they whip past under the skis and the snow itself is what tells you how fast you are going.
 * One draw call, and the height is only looked up when a streak is placed.
 */
export class GroundRush {
  readonly mesh: THREE.LineSegments;
  private spots = new Float32Array(RUSH * 3);
  private live = false;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RUSH * 6), 3));
    this.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xa9bdd4, transparent: true, opacity: 0, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(rider: { x: number; z: number; vx: number; vz: number }, amount: number, floor: (x: number, z: number) => number) {
    const flat = Math.hypot(rider.vx, rider.vz);
    this.mesh.visible = amount > 0.01 && flat > 8;
    if (!this.mesh.visible) {
      this.live = false;
      return;
    }
    (this.mesh.material as THREE.LineBasicMaterial).opacity = amount * 0.42;
    const dx = rider.vx / flat;
    const dz = rider.vz / flat;
    const len = Math.min(4.2, flat * 0.055);
    const line = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < RUSH; i++) {
      let x = this.spots[i * 3]!;
      let z = this.spots[i * 3 + 2]!;
      const ahead = (x - rider.x) * dx + (z - rider.z) * dz;
      const aside = (x - rider.x) * -dz + (z - rider.z) * dx;
      if (!this.live || ahead < -7 || ahead > 70 || Math.abs(aside) > 18) {
        // Fresh ones go in far ahead, so nothing pops up under your nose. Most hug the line you are on.
        const at = this.live ? 38 + Math.random() * 30 : 4 + Math.random() * 64;
        const off = (Math.random() < 0.6 ? 1.5 + Math.random() * 5 : 6 + Math.random() * 11) * (Math.random() < 0.5 ? -1 : 1);
        x = rider.x + dx * at - dz * off;
        z = rider.z + dz * at + dx * off;
        this.spots[i * 3] = x;
        this.spots[i * 3 + 1] = floor(x, z) + 0.05;
        this.spots[i * 3 + 2] = z;
      }
      const y = this.spots[i * 3 + 1]!;
      line.setXYZ(i * 2, x, y, z);
      line.setXYZ(i * 2 + 1, x - dx * len, y, z - dz * len);
    }
    this.live = true;
    line.needsUpdate = true;
  }
}

/** The pair of grooves a skier leaves in the snow. */
export class SkiTrail {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(TRAIL_POINTS * 4 * 3);
  private col = new Float32Array(TRAIL_POINTS * 4 * 4);
  private lastX = NaN;
  private lastZ = NaN;

  constructor() {
    const idx: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) {
      for (const o of [0, 2]) {
        const a = i * 4 + o;
        idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  clear() {
    this.col.fill(0);
    this.lastX = NaN;
  }

  /** `depth` 0 lifts the skis off the snow and breaks the line. */
  add(x: number, z: number, yaw: number, depth: number, spread: number, ground: (x: number, z: number) => number) {
    const fresh = Number.isNaN(this.lastX);
    if (!fresh && Math.hypot(x - this.lastX, z - this.lastZ) < 1) return;
    this.lastX = x;
    this.lastZ = z;
    this.pos.copyWithin(12, 0);
    this.col.copyWithin(16, 0);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    [-spread - 0.06, -spread + 0.06, spread - 0.06, spread + 0.06].forEach((o, i) => {
      const px = x + rx * o;
      const pz = z + rz * o;
      this.pos.set([px, ground(px, pz) + 0.035, pz], i * 3);
      this.col.set([0.36, 0.5, 0.8, depth], i * 4);
    });
    if (fresh) for (let i = 1; i < TRAIL_POINTS; i++) this.pos.copyWithin(i * 12, 0, 12);
    const geo = this.mesh.geometry;
    geo.getAttribute('position')!.needsUpdate = geo.getAttribute('color')!.needsUpdate = true;
  }
}

/** Splinters and ice chips from smashed obstacles. */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; s: number; life: number }[];
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private scale = new THREE.Vector3();

  constructor(private count = 90) {
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.15), new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.bits = Array.from({ length: count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), s: 0, life: 0 }));
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, new THREE.Color(0xffffff));
  }

  burst(at: THREE.Vector3, carry: THREE.Vector3, colors: number[], n = 26) {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (i + 1) % this.count;
      const b = this.bits[i]!;
      b.p.copy(at);
      b.p.y += Math.random() * 2.5;
      b.v.copy(carry).multiplyScalar(0.8 + Math.random() * 0.5);
      b.v.x += (Math.random() - 0.5) * 22;
      b.v.y += Math.random() * 13;
      b.v.z += (Math.random() - 0.5) * 8;
      b.s = 0.5 + Math.random() * 1.7;
      b.life = 1.3;
      this.mesh.setColorAt(i, new THREE.Color(colors[k % colors.length]));
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number) {
    this.bits.forEach((b, i) => {
      b.life -= dt;
      if (b.life > 0) {
        b.v.y -= 22 * dt;
        b.p.addScaledVector(b.v, dt);
        b.r.x += dt * 9;
        b.r.y += dt * 7;
      }
      const s = b.life > 0 ? b.s * Math.min(1, b.life * 2) : 0;
      this.mesh.setMatrixAt(i, this.m.compose(b.p, this.q.setFromEuler(b.r), this.scale.setScalar(s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A ring of light racing out across the snow from a hard landing. */
export class Shockwave {
  readonly group = new THREE.Group();
  private rings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number; size: number }[];
  private next = 0;

  constructor() {
    const geo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: 4 }, () => {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
      );
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, t: 1, size: 1 };
    });
  }

  fire(at: THREE.Vector3, slope: number, size: number, color: number) {
    const r = this.rings[this.next++ % this.rings.length]!;
    r.mesh.position.copy(at);
    r.mesh.rotation.x = slope;
    r.mesh.material.color.set(color);
    r.size = size;
    r.t = 0;
  }

  update(dt: number) {
    for (const r of this.rings) {
      r.t = Math.min(1, r.t + dt / 0.42);
      r.mesh.visible = r.t < 1;
      const out = 1 - Math.pow(1 - r.t, 3);
      r.mesh.scale.setScalar(0.4 + out * r.size);
      r.mesh.material.opacity = (1 - r.t) * 0.85;
    }
  }

  dispose() {
    this.rings[0]!.mesh.geometry.dispose();
    for (const r of this.rings) r.mesh.material.dispose();
  }
}

type Flame = [THREE.Color, THREE.Color];
const FIRE: Flame = [new THREE.Color(1.9, 1.5, 0.8), new THREE.Color(1.6, 0.35, 0.05)];
/** A drift's charge: blue, then orange, then violet when it is full. */
const SPARKS: Flame[] = [
  [new THREE.Color(1.2, 2.2, 2.6), new THREE.Color(0.1, 0.7, 2.2)],
  [new THREE.Color(2.4, 1.9, 0.8), new THREE.Color(2.2, 0.6, 0.05)],
  [new THREE.Color(2.6, 1.5, 2.6), new THREE.Color(1.5, 0.15, 2.4)],
];

/** Fire off the back of the skis while a rocket or turbo is burning. */
export class Afterburner {
  readonly group = new THREE.Group();
  private flames: THREE.Mesh[] = [];
  private mat: THREE.ShaderMaterial;
  private heat = 0;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, heat: { value: 0 }, core: { value: new THREE.Color(1.9, 1.5, 0.8) }, tip: { value: new THREE.Color(1.6, 0.35, 0.05) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv; uniform float time, heat; uniform vec3 core, tip;
        void main(){
          float along = 1.0 - vUv.y; // 0 at the ski, 1 at the tip of the flame
          float lick = 0.5 + 0.5 * sin(vUv.x * 25.0 + sin(along * 9.0 - time * 34.0) * 2.0);
          float a = (1.0 - along) * (0.45 + 0.55 * lick) * heat;
          vec3 c = mix(core, tip, smoothstep(0.05, 0.75, along));
          gl_FragColor = vec4(c * a, a);
        }`,
    });
    const geo = new THREE.CylinderGeometry(0.17, 0.02, 1, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(geo, this.mat);
      f.position.set(side * 0.13, 0.14, 0.55);
      f.frustumCulled = false;
      f.renderOrder = 4;
      this.flames.push(f);
      this.group.add(f);
    }
    this.group.rotation.order = 'YXZ';
  }

  update(dt: number, time: number, burning: number, at: { x: number; y: number; z: number; yaw: number; pitch: number }, charge = -1) {
    const look = charge < 0 ? FIRE : charge >= 1 ? SPARKS[2]! : charge > 0.6 ? SPARKS[1]! : SPARKS[0]!;
    (this.mat.uniforms['core']!.value as THREE.Color).copy(look[0]);
    (this.mat.uniforms['tip']!.value as THREE.Color).copy(look[1]);
    this.heat += (burning - this.heat) * (1 - Math.exp(-dt * (burning > this.heat ? 16 : 5)));
    this.group.visible = this.heat > 0.02;
    if (!this.group.visible) return;
    this.mat.uniforms['time']!.value = time;
    this.mat.uniforms['heat']!.value = this.heat;
    this.group.position.set(at.x, at.y, at.z);
    this.group.rotation.set(at.pitch, at.yaw, 0);
    this.flames.forEach((f, i) => f.scale.set(1, 1, (2 + Math.sin(time * 47 + i * 2) * 0.5) * this.heat));
  }

  dispose() {
    this.flames[0]!.geometry.dispose();
    this.mat.dispose();
  }
}
