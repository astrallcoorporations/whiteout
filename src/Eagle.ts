import * as THREE from 'three';
import { loadStowKitPack } from './loadStowKitPack';
import type { Skier } from './Skier';

const SPAN = 8.5; // metres, wing tip to wing tip
const SHOULDER = 0.09; // share of the span that is body and does not flap
const GRIP = 1.25; // talons sit this far below its back, above whoever it carries
const PASS = 3.6; // seconds from picking someone up to flying past the player

/** Eagle chase adds four of its own: shadow the player, climb to strike, dive, and pull up after a miss. */
type Phase = 'away' | 'circle' | 'swoop' | 'carry' | 'leave' | 'greet' | 'stalk' | 'mark' | 'dive' | 'miss' | 'offer' | 'tow' | 'escort';

/** How high over the player's feet it flies while offering its talons, and while carrying them under it. */
const OFFER_HIGH = 4.6;
const TOW_HIGH = 2.15 + GRIP;
type Job = 'rival' | 'player' | 'taken';

const tmp = new THREE.Vector3();
const goal = new THREE.Vector3();

/** The giant eagle that lives over the mountain and collects whoever falls. */
export class Eagle {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3();
  /** Called the moment the talons close. */
  onGrab: (at: THREE.Vector3) => void = () => undefined;
  /** Eagle chase: where the talons will close. Whoever runs the chase keeps it aimed until the dive locks. */
  readonly target = new THREE.Vector3();
  /** Eagle chase: asked as the talons close. Hand back whoever is under them, or null for a miss. */
  onStrike: (at: THREE.Vector3) => Skier | null = () => null;

  private phase: Phase = 'away';
  private job: Job = 'rival';
  private prey: Skier | null = null;
  private t = 0;
  private wait = 0;
  private swoopTime = 1;
  private side = 1;
  private from = new THREE.Vector3();
  private last = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = 0;
  private bank = 0;
  private beat = 0;
  private effort = 0;
  private flap = { value: 0 };
  private ready = false;
  private warn = 1;
  private lockAt = 0;
  /** Carrying the player: where to set them down, in how long, and whether it arrives flying (over 1) or hovering. */
  private drop_ = { to: new THREE.Vector3(), time: 0, rush: 1 };
  /** The ground, so nobody is dragged through it. */
  floor: ((x: number, z: number) => number) | null = null;
  /** Eagle chase: where it sits relative to the player while stalking, eased so it never lags behind at speed. */
  private offset = new THREE.Vector3();

  constructor() {
    this.group.visible = false;
    this.group.rotation.order = 'YXZ';
    loadStowKitPack('default')
      .then((pack) => pack.loadMesh('eagle'))
      .then((source) => {
        this.group.add(this.rig(source));
        this.ready = true;
      })
      .catch((err: unknown) => console.warn('Eagle unavailable', err));
  }

  /** At a chasm: low over the player with its talons down, or carrying them over. */
  get offering(): boolean {
    return this.phase === 'offer';
  }

  get towing(): boolean {
    return this.phase === 'tow';
  }

  /** Free to answer a chasm. Never while it has a rival in its talons. */
  get free(): boolean {
    return this.ready && this.phase !== 'swoop' && this.phase !== 'carry' && this.phase !== 'greet';
  }

  /**
   * Down from behind to fly low over the player with its talons out, arriving in `time` seconds. It stays there until
   * it is grabbed or sent away.
   */
  offer(me: { x: number; y: number; z: number }, time: number): boolean {
    if (!this.free) return false;
    this.drop();
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.from.set(me.x + this.side * 10, me.y + 20, me.z + 34);
    if (this.phase !== 'away') this.from.copy(this.position);
    this.position.copy(this.from);
    this.last.copy(this.from);
    this.swoopTime = Math.max(0.6, time);
    this.phase = 'offer';
    this.t = 0;
    return true;
  }

  /** Grabbed: carry the player under it. */
  tow() {
    if (this.phase !== 'offer') return;
    this.phase = 'tow';
    this.t = 0;
  }

  /** Let go of, or never grabbed: up and away over the far side. */
  away(speed: number) {
    if (this.phase !== 'offer' && this.phase !== 'tow') return;
    this.leave(speed);
    this.vel.y = 9;
  }

  /** Busy with a rival: worth looking back at. */
  get hunting(): boolean {
    return this.job === 'rival' && (this.phase === 'swoop' || this.phase === 'carry');
  }

  get carrying(): boolean {
    return this.phase === 'carry';
  }

  /** Eagle chase: climbing to strike or on the way down. */
  get striking(): boolean {
    return this.phase === 'mark' || this.phase === 'dive';
  }

  /** Eagle chase: 0..1 of the dive, -1 when it is not diving. */
  get diveShare(): number {
    return this.phase === 'dive' ? Math.min(1, this.t / this.swoopTime) : -1;
  }

  /** Eagle chase: past this point of the dive it has picked its spot and will not turn. */
  get locked(): boolean {
    return this.phase === 'dive' && this.t / this.swoopTime >= this.lockAt;
  }

  /** Eagle chase: seconds until the talons reach the snow. */
  get toStrike(): number {
    if (this.phase === 'mark') return Math.max(0, this.warn - this.t) + this.swoopTime;
    if (this.phase === 'dive') return Math.max(0, this.swoopTime - this.t);
    return Infinity;
  }

  /** Nowhere to be seen. */
  get idle(): boolean {
    return this.phase === 'away';
  }

  /** Eagle chase: free to be sent down again. */
  get stalking(): boolean {
    return this.phase === 'stalk';
  }

  /** Eagle chase: ride the sky out in front of the player, where they can always see it. */
  stalk(me: { x: number; y: number; z: number }) {
    if (!this.ready) return;
    this.drop();
    if (this.phase === 'away') {
      // In from behind, over their head.
      this.side = Math.random() < 0.5 ? -1 : 1;
      this.position.set(me.x + this.side * 8, me.y + 14, me.z + 30);
      this.last.copy(this.position);
    }
    this.offset.set(this.position.x - me.x, this.position.y - me.y, this.position.z - me.z);
    this.wait = 0;
    this.phase = 'stalk';
    this.t = 0;
  }

  /** Eagle chase: climb for `warn` seconds, then dive for `dive`. It keeps steering until `lockAt` of the dive. */
  strike(warn: number, dive: number, lockAt: number) {
    if (!this.ready || this.phase !== 'stalk') return;
    this.phase = 'mark';
    this.t = 0;
    this.warn = warn;
    this.swoopTime = dive;
    this.lockAt = lockAt;
    this.side = Math.random() < 0.5 ? -1 : 1;
  }

  clear() {
    this.drop();
    this.phase = 'away';
    this.group.visible = false;
  }

  /** Which side of its prey it stoops from, as a direction over the ground. */
  private side3 = new THREE.Vector3();

  /** Come down on someone. The player always comes before a rival. Returns false if it is busy. `out` is the side it comes from: over your shoulder unless told. */
  fetch(prey: Skier, job: Job, delay: number, swoopTime: number, out?: THREE.Vector3): boolean {
    if (!this.ready || (job === 'rival' && (this.phase === 'swoop' || this.phase === 'carry'))) return false;
    this.drop();
    this.prey = prey;
    this.job = job;
    this.wait = delay;
    this.swoopTime = swoopTime;
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.t = 0;
    this.phase = 'swoop';
    this.drop_.time = 0;
    if (out) this.side3.copy(out).setY(0).normalize();
    else this.side3.set(0, 0, 0);
    this.from.copy(prey.centre).add(out ? tmp.copy(this.side3).multiplyScalar(38).setY(21) : tmp.set(this.side * 15, 22, 24));
    this.position.copy(this.from);
    this.last.copy(this.from);
    return true;
  }

  /** Come over from behind, low and loud, just to be seen. */
  pass(me: { x: number; y: number; z: number; speed: number }) {
    if (!this.ready || this.phase !== 'away') return;
    this.job = 'rival';
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.wait = 0;
    this.position.set(me.x + this.side * 3, me.y + 16, me.z + 45);
    this.last.copy(this.position);
    this.leave(me.speed + 6);
    this.vel.y = -5;
  }

  /** Break out of the snow at `at` and fly beside the player for `time` seconds. */
  burst(at: THREE.Vector3, time: number): boolean {
    if (!this.ready || !this.free) return false;
    this.drop();
    this.phase = 'escort';
    this.t = this.wait = 0;
    this.warn = time;
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.position.set(at.x, at.y - 2.5, at.z);
    this.last.copy(this.position);
    this.from.copy(this.position);
    return true;
  }

  /** With the player in its talons: carry them to `to`, where they are let go `time` seconds from now. */
  deliver(to: THREE.Vector3, time: number, rush: number) {
    this.drop_.to.copy(to);
    this.drop_.time = time;
    this.drop_.rush = rush;
  }

  /** Set the player down and fly off ahead of them. */
  release(speed: number) {
    if (this.phase !== 'swoop' && this.phase !== 'carry') return;
    if (this.job !== 'player') return;
    this.drop();
    this.leave(speed);
  }

  private leave(speed: number) {
    this.phase = 'leave';
    this.t = 0;
    this.vel.set(this.side * 4, 4, -speed - 14);
  }

  private drop() {
    if (this.prey) this.prey.hold = null;
    this.prey = null;
  }

  /** `arch` is the finish, once it is close enough to matter. */
  update(dt: number, time: number, me: { x: number; y: number; z: number; speed: number }, arch: THREE.Vector3 | null, finished: boolean) {
    if (!this.ready) return;
    if (finished && this.phase !== 'greet') {
      if (this.phase === 'away') this.position.set(me.x + 18, me.y + 16, me.z - 20);
      this.drop();
      this.phase = 'greet';
      this.t = 0;
    }
    if (arch && this.phase === 'away') {
      this.phase = 'circle';
      this.position.copy(arch);
      this.last.copy(arch);
    }
    if (!arch && this.phase === 'circle') this.phase = 'away';
    this.group.visible = this.phase !== 'away';
    if (!this.group.visible || dt <= 0) return;

    if (this.wait > 0) {
      this.wait -= dt;
      this.group.visible = false;
      return;
    }
    this.t += dt;
    let work = 0.35;
    const p = this.position;
    switch (this.phase) {
      case 'circle': {
        const a = time * 0.7;
        p.set(arch!.x + Math.cos(a) * 9, arch!.y + 6 + Math.sin(time * 0.9) * 0.8, arch!.z + Math.sin(a) * 9);
        break;
      }
      case 'swoop': {
        // A dive that levels out over the snow just behind them.
        const k = Math.min(1, this.t / this.swoopTime);
        goal.copy(this.prey!.centre);
        goal.y += GRIP + 0.3;
        const u = 1 - k;
        const low = this.side3.lengthSq() ? tmp.copy(goal).addScaledVector(this.side3, 15).setY(goal.y + 2.6) : tmp.copy(goal).add({ x: this.side * 3, y: 4, z: 14 } as THREE.Vector3);
        p.copy(this.from).multiplyScalar(u * u).addScaledVector(low, 2 * u * k).addScaledVector(goal, k * k);
        work = k > 0.7 ? 1.5 : 0.1;
        if (k >= 1) {
          this.phase = 'carry';
          this.t = 0;
          this.from.copy(p);
          this.prey!.hold = new THREE.Vector3(p.x, p.y - GRIP, p.z);
          this.onGrab(p);
        }
        break;
      }
      case 'carry': {
        work = 1.3;
        if (this.job === 'rival') {
          // Up off the snow, then right over the player's head with the rider dangling.
          const k = THREE.MathUtils.smootherstep(this.t, 0, PASS);
          goal.set(me.x + this.side * 4, me.y + 6.5, me.z - 36);
          p.lerpVectors(this.from, goal, k);
          p.y += Math.sin(k * Math.PI) * 5 + Math.min(1, this.t) * 3;
          if (this.t > PASS) {
            const { prey } = this;
            this.leave(me.speed);
            this.prey = prey;
          }
        } else if (this.job === 'player' && this.drop_.time > 0) {
          // Straight up out of the hole on three heavy beats, over the snow, and down to where they can ride again.
          const { to, time: span, rush } = this.drop_;
          const k = Math.min(1, this.t / span);
          const go = rush > 1 ? Math.pow(k, rush) : k * k * (3 - 2 * k);
          p.lerpVectors(this.from, to, go);
          p.y = this.from.y + (to.y - this.from.y) * k + Math.sin(Math.PI * Math.pow(k, 0.72)) * 5.2;
          if (this.floor) p.y = Math.max(p.y, this.floor(p.x, p.z) + GRIP + 1.15 * Math.min(1, k * 5));
          work = 1.6;
        } else if (this.job === 'player') p.set(this.from.x, this.from.y + this.t * this.t * 5 + this.t * 3, this.from.z - this.t * 9);
        else {
          // End of the run: round and round, up into the sky, for as long as the results are up.
          const k = THREE.MathUtils.smoothstep(this.t, 0, 4);
          const a = this.t * 0.45;
          p.set(this.from.x + Math.sin(a) * 15 * k, this.from.y + 15 * k + Math.sin(time) * 0.5, this.from.z - 22 * k + (1 - Math.cos(a)) * 15 * k);
        }
        break;
      }
      case 'offer': {
        // A long dive that levels out just over their head, talons dropped and wings wide.
        const k = Math.min(1, this.t / this.swoopTime);
        goal.set(me.x, me.y + OFFER_HIGH + Math.sin(time * 7) * 0.12, me.z - 1.2);
        const u = 1 - k;
        const low = tmp.copy(goal).add({ x: this.side * 4, y: 3, z: 16 } as THREE.Vector3);
        if (k < 1) p.copy(this.from).multiplyScalar(u * u).addScaledVector(low, 2 * u * k).addScaledVector(goal, k * k);
        else p.lerp(goal, 1 - Math.exp(-14 * dt));
        work = k > 0.6 ? 1.4 : 0.15;
        break;
      }
      case 'tow': {
        // Heavy now. Big slow beats, and the rider swings under it.
        work = 1.7;
        goal.set(me.x, me.y + TOW_HIGH, me.z - 0.3);
        p.lerp(goal, 1 - Math.exp(-(this.t < 0.25 ? 10 : 30) * dt));
        break;
      }
      case 'stalk': {
        // Out ahead and up, drifting side to side, keeping pace.
        work = 0.5;
        goal.set(this.side * 9 + Math.sin(time * 0.6) * 5, 15 + Math.sin(time * 1.3) * 1.5, -32);
        this.offset.lerp(goal, 1 - Math.exp(-1.2 * dt));
        p.set(me.x + this.offset.x, me.y + this.offset.y, me.z + this.offset.z);
        break;
      }
      case 'escort': {
        // Straight up out of the hole, then down to the player's shoulder, wing tips almost touching the snow.
        const up = Math.min(1, this.t / 1.1);
        work = 1.6 - up;
        goal.set(me.x + this.side * (4.6 + Math.sin(time * 0.7) * 1.1), me.y + 2.5 + Math.sin(time * 1.1) * 0.5, me.z - 7.5);
        this.from.y += (1 - up) * 24 * dt;
        this.from.z -= me.speed * 0.9 * dt;
        p.copy(this.from).lerp(goal, THREE.MathUtils.smoothstep(this.t, 0.5, 2.2));
        if (this.t > this.warn) this.leave(me.speed + 4);
        break;
      }
      case 'mark': {
        // Further out and higher, wings hammering: the warning.
        work = 1.4;
        goal.set(this.side * 5, 24, -46);
        this.offset.lerp(goal, 1 - Math.exp(-2.5 * dt));
        p.set(me.x + this.offset.x, me.y + this.offset.y, me.z + this.offset.z);
        if (this.t >= this.warn) {
          this.phase = 'dive';
          this.t = 0;
          this.from.copy(p);
        }
        break;
      }
      case 'dive': {
        // Wings folded, straight down the line at wherever it means to be.
        const k = Math.min(1, this.t / this.swoopTime);
        goal.copy(this.target);
        goal.y += GRIP + 0.3;
        const u = 1 - k;
        const low = tmp.copy(goal).add({ x: this.side * 2, y: 5, z: 6 } as THREE.Vector3);
        p.copy(this.from).multiplyScalar(u * u).addScaledVector(low, 2 * u * k).addScaledVector(goal, k * k);
        work = k > 0.75 ? 1.6 : 0.05;
        if (k >= 1) {
          const caught = this.onStrike(this.target);
          if (caught) {
            this.prey = caught;
            this.job = 'taken';
            this.phase = 'carry';
            this.t = 0;
            this.from.copy(p);
            caught.hold = new THREE.Vector3(p.x, p.y - GRIP, p.z);
            this.onGrab(p);
          } else {
            this.phase = 'miss';
            this.t = 0;
            this.vel.set(this.side * 6, 10, -me.speed - 8);
          }
        }
        break;
      }
      case 'miss':
        // Talons full of snow: beat back up into the sky ahead, then settle into the stalk again.
        work = 1.3;
        this.vel.y += 3 * dt;
        p.addScaledVector(this.vel, dt);
        if (this.t > 1.2) {
          this.offset.set(p.x - me.x, p.y - me.y, p.z - me.z);
          this.phase = 'stalk';
          this.t = 0;
        }
        break;
      case 'leave':
        work = 1;
        this.vel.y += 5 * dt;
        p.addScaledVector(this.vel, dt);
        if (this.t > 4.5) {
          this.drop();
          this.phase = 'away';
        }
        break;
      case 'greet':
        work = 1.1;
        goal.set(me.x - 1.6, me.y + 3.9 + Math.sin(time * 2.2) * 0.25, me.z + 8);
        p.lerp(goal, 1 - Math.exp(-2.6 * dt));
        break;
    }

    // Point where it is going and lean into turns.
    tmp.copy(p).sub(this.last).divideScalar(dt);
    this.last.copy(p);
    const flat = Math.hypot(tmp.x, tmp.z);
    const want = this.phase === 'greet' || flat < 2 ? 0 : Math.atan2(-tmp.x, -tmp.z);
    const turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += turn * (1 - Math.exp(-6 * dt));
    this.bank += (THREE.MathUtils.clamp(turn * 1.4, -0.7, 0.7) - this.bank) * (1 - Math.exp(-5 * dt));
    this.effort += (work - this.effort) * (1 - Math.exp(-6 * dt));
    this.beat += dt * (3 + this.effort * 5);
    // Quick down, slower up, and the body rides against the stroke.
    const stroke = Math.sin(this.beat + Math.sin(this.beat) * 0.35);
    this.flap.value = 0.12 + stroke * (0.12 + this.effort * 0.42);
    const climb = THREE.MathUtils.clamp(Math.atan2(tmp.y, Math.max(8, flat)), -0.8, 0.5);
    this.group.position.copy(p);
    this.group.position.y -= stroke * 0.16 * this.effort;
    this.group.rotation.set(climb * 0.7 + (this.phase === 'greet' ? 0.3 : 0), this.yaw, this.bank);
    if (this.prey?.hold) this.prey.hold.set(p.x, p.y - GRIP, p.z);
  }

  /** Bake the model to metres facing -Z, and teach its material to beat the wings. */
  private rig(source: THREE.Group): THREE.Group {
    source.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(source);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    const k = SPAN / Math.max(size.x, size.z);
    const place = new THREE.Matrix4()
      .makeRotationY(EAGLE_TURN)
      .multiply(new THREE.Matrix4().makeScale(k, k, k))
      .multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));
    const out = new THREE.Group();
    source.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const from = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
      const geo = mesh.geometry.clone();
      const raw = geo.getAttribute('position');
      const m = place.clone().multiply(mesh.matrixWorld);
      const pos = new Float32Array(raw.count * 3);
      for (let i = 0; i < raw.count; i++) tmp.fromBufferAttribute(raw, i).applyMatrix4(m).toArray(pos, i * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ map: (from as THREE.MeshStandardMaterial).map ?? null, roughness: 0.75, side: THREE.DoubleSide });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms['uFlap'] = this.flap;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uFlap;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float wing = max(0.0, abs(position.x) - ${(SPAN * SHOULDER).toFixed(3)});
            // The tips lag behind the stroke, which bends the wing.
            float bend = uFlap * (0.65 + 0.16 * wing);
            transformed.y += wing * sin(bend);
            transformed.x -= sign(position.x) * wing * (1.0 - cos(bend));`,
          );
      };
      const baked = new THREE.Mesh(geo, mat);
      baked.castShadow = true;
      baked.frustumCulled = false;
      out.add(baked);
    });
    return out;
  }
}

/** Turns the generated model so its beak points down -Z. */
const EAGLE_TURN = Math.PI;
