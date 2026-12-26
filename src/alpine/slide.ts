import * as THREE from 'three';
import type { Field } from './field';
import type { Air } from './light';
import { Spray } from './spray';

const STEP = 4; // metres between the points of the way the rider came
const HALF = 36; // half the width of the front
const BREAKS = 2.4; // seconds from the crack to the snow being on your heels
const POURS = 5.5; // seconds the face you saw let go keeps coming down

type Vec = { x: number; y: number; z: number };

/** An avalanche on the open mountain: it lets go beside you, pours into the way you came and runs down after you. */
export class Slide {
  readonly mesh: THREE.Mesh;
  /** Metres between it and the rider. */
  gap = 95;
  active = false;
  /** Seconds since it broke loose. */
  age = 0;
  private puffs: Spray;
  private path: THREE.Vector3[] = [];
  private from = new THREE.Vector3();
  private toward = new THREE.Vector3();
  private debt = 0;
  private spill = 0;
  private wash = 0; // seconds left of it rolling over whoever it caught
  private way = new THREE.Vector3(0, 0, -1);
  private over = new THREE.Vector3();

  constructor(private field: Field, air: Air, puff: THREE.Texture, grain: THREE.Texture) {
    this.puffs = new Spray(640, air, puff, grain);
    this.puffs.material.uniforms['uSunny']!.value = 0.62;
    this.mesh = this.puffs.mesh;
    this.mesh.renderOrder = 90;
  }

  /** Quiet again, with nothing left in the air. */
  clear() {
    this.active = false;
    this.path.length = this.age = this.debt = this.wash = 0;
    this.gap = 95;
    this.puffs.clear();
  }

  /** Runs out of slope. What is in the air settles by itself. */
  stop() {
    this.active = false;
  }

  /** Remember the way the rider came: that is the way it will follow. */
  trail(at: THREE.Vector3) {
    const last = this.path[this.path.length - 1];
    if (last && last.distanceToSquared(at) < STEP * STEP) return;
    const p = this.path.length > 60 ? this.path.shift()! : new THREE.Vector3();
    this.path.push(p.copy(at));
  }

  /** The whole slope lets go: the face up ahead, where they can see it, and everything behind them. */
  start(at: THREE.Vector3, yaw: number, gap: number) {
    const { field } = this;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const eye = at.y + 2.4;
    let best = -Infinity;
    // The nearest face ahead with nothing in the way: no roll of the slope, and no trees beside the run.
    for (const ahead of [170, 230, 300, 380, 470])
      for (const side of [-0.62, -0.42, 0.42, 0.62]) {
        const x = at.x + (fx - fz * side) * ahead;
        const z = at.z + (fz + fx * side) * ahead;
        const y = field.base(x, z);
        let clear = Infinity;
        for (let k = 0.08; k < 0.93; k += 0.05) {
          const from = k * ahead;
          const line = eye + (y + 9 - eye) * k;
          clear = Math.min(clear, line - field.base(at.x + (x - at.x) * k, at.z + (z - at.z) * k) - (from > 28 && from < 190 ? 8 : 0));
        }
        const worth = Math.min(0, clear) * 40 - ahead;
        if (worth <= best) continue;
        best = worth;
        this.from.set(x, y, z);
      }
    // Straight down from there.
    const { x, z } = this.from;
    this.toward.set(field.base(x - 14, z) - field.base(x + 14, z), 0, field.base(x, z - 14) - field.base(x, z + 14)).normalize();
    this.active = true;
    this.age = this.debt = this.spill = 0;
    this.gap = gap;
  }

  /** It has them: straight over the top at `pace`. */
  engulf(at: Vec, pace: number) {
    this.active = false;
    this.wash = 1.1;
    this.over.set(at.x, at.y, at.z);
    const { way } = this;
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * 6.283;
      const r = 2 + Math.random() * 11;
      const x = at.x + Math.cos(a) * r - way.x * 7;
      const z = at.z + Math.sin(a) * r - way.z * 7;
      const lump = i % 3 === 0;
      const v = pace * (0.5 + Math.random() * 0.6);
      this.puffs.throw(x, this.field.base(x, z) + Math.random() * 3.5, z, way.x * v, -pace * 0.25 + 1 + Math.random() * 4, way.z * v, lump ? 0.2 + Math.random() * 0.5 : 2.4 + Math.random() * 3.4, 1 + Math.random() * 1.3, lump ? 1 : 0.75, lump ? 0 : 0.7, 0.7, lump ? 11 : 0.4, lump ? 1 : 0);
    }
  }

  /** Throw its snow. `pace` is how fast the front is running, m/s. */
  step(dt: number, rider: { at: THREE.Vector3; vel: THREE.Vector3; yaw: number }, pace: number) {
    this.puffs.material.uniforms['uRider']!.value.set(rider.at.x, this.active ? rider.at.y + 0.9 : -1e4, rider.at.z);
    if (this.wash > 0) {
      this.wash -= dt;
      this.over.addScaledVector(this.way, pace * 0.6 * dt);
      this.debt = Math.min(12, this.debt + dt * 90);
      for (; this.debt >= 1; this.debt--) this.roll(this.over, this.way, pace, 20, 1 + this.wash * 5);
      return;
    }
    if (!this.active) return;
    this.age += dt;
    this.debt = Math.min(16, this.debt + dt * 190);
    const chasing = this.age > BREAKS;
    if (this.age < POURS) {
      // The slab letting go: a line of smoke along the slope, pouring down it.
      const { from, toward } = this;
      from.addScaledVector(toward, (6 + this.age * 4) * dt);
      const n = Math.floor(chasing ? this.debt * 0.35 : this.debt);
      for (let i = 0; i < n; i++) this.roll(from, toward, 10 + this.age * 5, 58, 13 + this.age * 5);
      this.debt -= n;
      if (!chasing) return;
    }
    const { path, way } = this;
    const at = path[Math.max(0, path.length - 1 - Math.round(this.gap / STEP))];
    if (!at) return;
    const next = path[Math.min(path.length - 1, Math.max(0, path.length - 1 - Math.round(this.gap / STEP)) + 3)]!;
    if (next.distanceToSquared(at) > 1) way.copy(next).sub(at).setY(0).normalize();
    else way.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
    for (; this.debt >= 1; this.debt--) this.roll(at, way, pace, HALF, 12);

    // Close enough to feel: lumps and smoke racing past on either side.
    const near = 1 - this.gap / 36;
    this.spill = near > 0 ? Math.min(6, this.spill + dt * 130 * near) : 0;
    for (; this.spill >= 1; this.spill--) {
      const side = (Math.random() < 0.5 ? -1 : 1) * (2.6 + Math.random() * 11);
      const lump = Math.random() < 0.6;
      const x = rider.at.x - way.x * 7 - way.z * side;
      const z = rider.at.z - way.z * 7 + way.x * side;
      const v = 5 + Math.random() * 15;
      this.puffs.throw(x, this.field.base(x, z) + 0.4 + Math.random() * 1.2, z, rider.vel.x + way.x * v, rider.vel.y + 1 + Math.random() * (lump ? 6 : 2.5), rider.vel.z + way.z * v, lump ? 0.1 + Math.random() ** 2 * 0.42 : 1.2 + Math.random() * 2, 0.9 + Math.random() * 0.8, lump ? 1 : 0.5, lump ? 0 : 1.2, 0.15, lump ? 9 : 0.5, lump ? 1 : 0.1);
    }
  }

  /** One piece of the front: the tall smoke, the boil at its foot, or a block bounding out of it. */
  private roll(at: Vec, way: THREE.Vector3, pace: number, half: number, tall: number) {
    const across = Math.random() * 2 - 1;
    const back = Math.random() ** 2 * 26;
    const x = at.x - way.x * back - way.z * across * half;
    const z = at.z - way.z * back + way.x * across * half;
    const y = this.field.base(x, z);
    // The slope falls away in front of it, and it follows the slope.
    const drop = (this.field.base(x + way.x * 12, z + way.z * 12) - y) / 12;
    const pick = Math.random();
    const crown = 1 - across * across * 0.55;
    if (pick < 0.56) {
      const v = pace * (0.72 + Math.random() * 0.45);
      const size = (3.2 + Math.random() * 3.8) * (0.5 + tall / 24);
      const up = Math.random() ** 1.5;
      this.puffs.throw(x, y + size * 0.3 + up * tall * crown, z, way.x * v, drop * v + 0.6 + up * 4.5, way.z * v, size, 1.3 + Math.random() * 1.2, 0.86, 0.75, 0.3, 0.4, 0.42 * (1 - Math.min(1, up * 1.5 + Math.random() * 0.25)));
    } else if (pick < 0.8) {
      const v = pace * (1 + Math.random() * 0.4);
      const size = 1.6 + Math.random() * 2.2;
      this.puffs.throw(x + way.x * back, y + size * 0.3, z + way.z * back, way.x * v, drop * v + 0.8 + Math.random() * 3, way.z * v, size, 0.7 + Math.random() * 0.8, 0.95, 1, 0.8, 3, 0.2 + Math.random() * 0.24);
    } else {
      const v = pace * (1.05 + Math.random() * 0.5);
      this.puffs.throw(x + way.x * back, y + 0.6 + Math.random() * 3, z + way.z * back, way.x * v, drop * v + 3 + Math.random() * 7, way.z * v, 0.25 + Math.random() ** 2 * 1.1, 0.7 + Math.random() * 0.6, 1, 0, 0.1, 13, 1);
    }
  }

  update(dt: number) {
    this.puffs.update(dt);
    this.mesh.visible = this.puffs.alive > 0 || this.active || this.wash > 0;
  }

  dispose() {
    this.puffs.dispose();
  }
}
