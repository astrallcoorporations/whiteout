import { SkiPhysics } from './SkiPhysics';
import { drive } from './bot';
import { lineX } from './terrain';
import type { Outfit, Ride } from './models';

export interface RivalSpec {
  name: string;
  outfit: Outfit;
  ride: Ride;
  /** shover: quick fists. showoff: tricks off every jump. grudge: comes after you once you have hit him. */
  habit: 'shover' | 'showoff' | 'grudge';
  lane: number; // preferred offset from the racing line
  lead: number; // how far ahead of the player they try to sit, in metres
}

export const RIVALS: RivalSpec[] = [
  { name: 'Moose', habit: 'shover', ride: 'skis', lane: -3.4, lead: 30, outfit: { jacket: 0x2f9e3a, trim: 0xffc21f, trousers: 0x1f3324 } },
  { name: 'Yuki', habit: 'showoff', ride: 'skis', lane: 3.4, lead: 14, outfit: { jacket: 0x8a3fd1, trim: 0xff7ac2, trousers: 0x2c2346 } },
  { name: 'Bjorn', habit: 'grudge', ride: 'sledge', lane: -1.6, lead: -6, outfit: { jacket: 0xf07a1c, trim: 0x3a4a66, trousers: 0x3a3f4c } },
];

const CATCH_UP = 4; // m/s^2, always weaker than a good landing's boost
const RESPAWN = 2.2;
const MAX_BEHIND = 70;

/** A CPU racer. Same physics as the player, plus a gentle pull that keeps the race close. */
export class Rival {
  readonly skier = new SkiPhysics();
  steer = 0;
  downFor = 0;
  /** Seconds they stay down this time. */
  respawn = RESPAWN;
  /** Being hauled over by the player, signed by side. */
  tug = 0;
  wasAhead = true;
  passCooldown = 0;
  /** Seconds of race time lost to being knocked over by the player. */
  lost = 0;
  /** Seconds spent shoulder to shoulder with the player, and until they swing again. */
  beside = 0;
  swingWait = 0;
  /** -1..1 while throwing a shoulder, signed by side. */
  swing = 0;
  /** Seconds of anger left, and where the player is while it lasts. */
  grudge = 0;
  hunt: number | null = null;
  private time = 0;

  /** An empty place in an online race. */
  away = false;

  constructor(public spec: RivalSpec, private index: number) {
    this.skier.sled = spec.ride === 'sledge';
  }

  reset() {
    this.skier.reset(1.5 + this.index * 1.2, [-4.6, 4.6, -8.4][this.index]);
    this.respawn = RESPAWN;
    this.hunt = null;
    this.grudge = this.tug = this.steer = this.downFor = this.passCooldown = this.lost = this.beside = this.swingWait = this.swing = 0;
    this.time = this.index * 7;
    this.wasAhead = true;
  }

  /** `target` is where this racer should be by now in a race. Without it they pace themselves to the player. */
  step(dt: number, playerDistance: number, playerSpeed: number, avalanche = -Infinity, target: number | null = null) {
    const p = this.skier;
    this.time += dt;
    this.passCooldown = Math.max(0, this.passCooldown - dt);

    // The slide takes anyone it catches, and it costs them the same as it costs you.
    if (!p.dead && p.distance < avalanche - 2) {
      p.kill('avalanche');
      if (target !== null) this.lost += 2.5;
    }
    if (p.dead) {
      this.downFor += dt;
      if (this.downFor <= this.respawn) return;
      // Carried off by the eagle, they are set down again near where they should be by now, behind the player.
      const dropped = this.respawn > RESPAWN && target !== null ? Math.min(target, playerDistance - 45) : 0;
      if (target !== null) this.rejoin(Math.max(p.distance + 4, avalanche + 34, dropped), 34);
      else this.rejoin(Math.max(avalanche + 20, Math.min(p.distance, playerDistance - 30)), playerSpeed);
      return;
    }
    if (target === null && p.distance < playerDistance - MAX_BEHIND) this.rejoin(playerDistance - MAX_BEHIND * 0.7, playerSpeed);

    this.grudge = Math.max(0, this.grudge - dt);
    const lane = this.hunt === null ? this.spec.lane : Math.max(-10, Math.min(10, this.hunt - lineX(p.distance)));
    const input = drive(p, lane);
    if (this.spec.habit === 'showoff' && !p.grounded) input.trick = 'any';
    this.steer += (input.steer - this.steer) * 0.12;
    p.step(dt, { ...input, steer: this.steer });

    if (p.grounded && !p.dead) {
      const wanted = target !== null ? 0 : this.spec.lead + Math.sin(this.time / 6) * 14;
      const gap = p.distance - (target ?? playerDistance);
      if (target !== null) p.push(Math.max(-1, Math.min(1, -gap / 12)) * 10 * dt);
      else p.push(Math.max(-1, Math.min(1, (wanted - gap) / 30)) * CATCH_UP * dt);
    }
  }

  private rejoin(distance: number, speed: number) {
    this.skier.reset(Math.max(5, distance), this.spec.lane, Math.max(16, speed));
    this.downFor = 0;
    this.respawn = RESPAWN;
  }
}
