import * as THREE from 'three';
import { loadStowKitPack } from './loadStowKitPack';
import type { Skier } from './Skier';

const SPAN = 8.5; // metres, wing tip to wing tip
const SHOULDER = 0.09; // share of the span that is body and does not flap
const GRIP = 1.25; // talons sit this far below its back, above whoever it carries
const PASS = 3.6; // seconds from picking someone up to flying past the player

type Phase = 'away' | 'circle' | 'swoop' | 'carry' | 'leave' | 'greet';
type Job = 'rival' | 'player' | 'taken';

const tmp = new THREE.Vector3();
const goal = new THREE.Vector3();

/** The giant eagle that lives over the mountain and collects whoever falls. */
export class Eagle {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3();
  /** Called the moment the talons close. */
  onGrab: (at: THREE.Vector3) => void = () => undefined;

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

  /** Busy with a rival: worth looking back at. */
  get hunting(): boolean {
    return this.job === 'rival' && (this.phase === 'swoop' || this.phase === 'carry');
  }

  get carrying(): boolean {
    return this.phase === 'carry';
  }

  clear() {
    this.drop();
    this.phase = 'away';
    this.group.visible = false;
  }

  /** Come down on someone. The player always comes before a rival. Returns false if it is busy. */
  fetch(prey: Skier, job: Job, delay: number, swoopTime: number): boolean {
    if (!this.ready || (job === 'rival' && (this.phase === 'swoop' || this.phase === 'carry'))) return false;
    this.drop();
    this.prey = prey;
    this.job = job;
    this.wait = delay;
    this.swoopTime = swoopTime;
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.t = 0;
    this.phase = 'swoop';
    this.from.copy(prey.centre).add(tmp.set(this.side * 15, 22, 24));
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
        const low = tmp.copy(goal).add({ x: this.side * 3, y: 4, z: 14 } as THREE.Vector3);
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
        } else if (this.job === 'player') p.set(this.from.x, this.from.y + this.t * this.t * 5 + this.t * 3, this.from.z - this.t * 9);
        else {
          // End of the run: round and round, up into the sky, for as long as the results are up.
          const k = THREE.MathUtils.smoothstep(this.t, 0, 4);
          const a = this.t * 0.45;
          p.set(this.from.x + Math.sin(a) * 15 * k, this.from.y + 15 * k + Math.sin(time) * 0.5, this.from.z - 22 * k + (1 - Math.cos(a)) * 15 * k);
        }
        break;
      }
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
