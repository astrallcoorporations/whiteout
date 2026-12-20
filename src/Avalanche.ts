import { ACT_LEN, CHASE_LEN, FIRST_TRIGGER, course, isRace, rimHeight, trackCenter, bendsNear, tunnelAt, type Obstacle } from './terrain';

const START_GAP = 95;
const FIRST_GAP = 175; // it breaks loose far up the mountain and has to run you down
const RUN_DOWN = 6.5; // seconds it takes to get onto your heels
const OMEN = 130; // metres of rumbling before it goes
/** It never trails further back than this. The leash shortens as the chase goes on. */
const LOOSE = 66;
const TIGHT = 33;
const TIGHTEN = 11; // seconds
/** Get this high with the wave this close and it surges underneath you. */
const SURGE_HEIGHT = 8;
const SURGE_GAP = 60;
const SURGE_SPEED = 270;
const SURF_LEAD = 30; // how far the front runs ahead of a rider

/** Seconds from the mountain cracking to it slamming down across the valley. */
export const FALL_TIME = 2.7;
/** How far past the trigger the tower comes down. */
const TOWER_AHEAD = 300;
const BOULDERS = 7;

/** The front is a liquid: columns across the valley that surge, slosh and drag on their neighbours. */
export const FRONT_HALF = 58;
const COLUMNS = 48;
const BANK_LEAD = 78; // how far the sides run ahead once it is on your heels
const PULL = 2.6; // how hard a column heads for where it wants to be
const DRAG_ON = 46; // how hard it drags its neighbours along
const THICK = 1.5; // and how quickly the sloshing dies
/** The face bulges this far ahead of its foot, and that is where it touches you. */
export const FACE = 5;

export interface Boulder extends Obstacle {
  vx: number;
  vy: number;
  vz: number;
  spin: number;
}

/** The chase: a mountain collapses, and what comes down behind you keeps coming. */
export class Avalanche {
  active = false;
  /** Course position of the leading edge. */
  distance = 0;
  speed = 0;
  wave = 0;
  time = 0;
  /** True while the wave is passing under an airborne skier, or carrying one. */
  under = false;
  /** Metres a second it goes easier on someone who keeps losing here. */
  mercy = 0;
  private cooldown = 0;
  /** Extra room while the rider is picking through hairpins. */
  private slack = 0;
  boulders: Boulder[] = [];
  private lead = new Float32Array(COLUMNS + 1);
  private rush = new Float32Array(COLUMNS + 1);

  reset() {
    this.lead.fill(0);
    this.rush.fill(0);
    this.active = this.under = false;
    this.slack = this.cooldown = this.wave = this.time = this.distance = this.speed = 0;
    this.boulders = [];
  }

  /** How far the front at `off` metres from the middle runs ahead of `distance`. */
  leadAt(off: number): number {
    const u = Math.max(0, Math.min(COLUMNS - 0.001, ((off + FRONT_HALF) / (2 * FRONT_HALF)) * COLUMNS));
    const i = Math.floor(u);
    return this.lead[i]! + (this.lead[i + 1]! - this.lead[i]!) * (u - i);
  }

  /** Metres of snow over a point: above 0 is inside the slide. */
  depthAt(s: number, off: number): number {
    return this.active ? this.distance + this.leadAt(off) + FACE - s : -Infinity;
  }

  private flow(dt: number, player: number) {
    const gap = player - this.distance;
    const near = 1 - Math.max(0, Math.min(1, (gap - 30) / 50));
    for (let i = 0; i <= COLUMNS; i++) {
      const off = Math.abs((i / COLUMNS) * 2 - 1) * FRONT_HALF;
      const bank = Math.max(0, Math.min(1, (off - 17) / 20));
      // Surges roll across the face. They are strongest up the banks, where it is thinnest.
      const surge = (Math.sin(this.time * 1.9 + i * 0.42) + Math.sin(this.time * 3.1 - i * 0.77) * 0.6) * (1.2 + bank * 9);
      const want = bank * bank * (3 - 2 * bank) * BANK_LEAD * near + surge;
      const left = this.lead[Math.max(0, i - 1)]!;
      const right = this.lead[Math.min(COLUMNS, i + 1)]!;
      const here = this.lead[i]!;
      this.rush[i]! += ((want - here) * PULL + (left + right - 2 * here) * DRAG_ON - this.rush[i]! * THICK) * dt;
    }
    for (let i = 0; i <= COLUMNS; i++) this.lead[i]! += this.rush[i]! * dt;
  }

  private get leash(): number {
    const k = Math.min(1, this.time / TIGHTEN);
    // It lunges and falls back, so there is always another scare coming.
    return LOOSE + (TIGHT - LOOSE) * k * k * (3 - 2 * k) + Math.sin(this.time * 0.75) * 7 * k + this.late + this.slack;
  }

  /** Extra metres it is still behind while it comes down from where it broke. */
  private get late(): number {
    const left = Math.max(0, 1 - this.time / RUN_DOWN);
    return (FIRST_GAP - LOOSE) * left * (2 - left);
  }

  /** 0..1: the mountain groaning before anything moves. */
  omen(player: number): number {
    return this.active ? 0 : Math.max(0, Math.min(1, (player - this.trigger + OMEN) / OMEN));
  }

  private get trigger(): number {
    if (isRace()) return this.wave === 0 && course.slideAt !== null ? course.slideAt : Infinity;
    return FIRST_TRIGGER + this.wave * ACT_LEN;
  }

  get towerS(): number {
    return this.trigger + TOWER_AHEAD;
  }

  get towerSide(): number {
    return this.wave % 2 ? -1 : 1;
  }

  /** 0 standing, 1 down across the valley. */
  get fall(): number {
    if (!this.active) return 0;
    const t = Math.min(1, this.time / FALL_TIME);
    return t * t * t;
  }

  /** Give a skier who just got up some room. */
  fallBack(player: number) {
    this.under = false;
    this.distance = Math.min(this.distance, player - START_GAP);
    // It has to work its way back up to you.
    if (this.time > FALL_TIME) this.time = Math.max(FALL_TIME + 0.1, this.time - 9);
    this.lead.fill(0);
    this.rush.fill(0);
  }

  step(dt: number, player: number, height = 0, surfing = false): 'start' | 'impact' | 'escaped' | null {
    this.stepBoulders(dt, player);
    if (!this.active) {
      if (player < this.trigger) return null;
      this.active = true;
      this.time = 0;
      this.distance = player - FIRST_GAP;
      return 'start';
    }
    this.slack += ((bendsNear(player, 30) ? 26 : 0) - this.slack) * (1 - Math.exp(-dt * 1.2));
    const last = this.time;
    this.time += dt;
    this.flow(dt, player);
    // Speeds up all the way through, so the danger peaks at the end.
    // Hairpins slow it as much as they slow you.
    const winding = bendsNear(this.distance + 40) !== null;
    this.speed = (winding ? 0.62 : 1) * Math.min(70, (isRace() ? course.slidePace : 37 + this.wave * 2.6) + this.time * 0.2 - this.mercy);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const wasUnder = this.under;
    const gap = player - this.distance;
    // In a race it is solid: get caught and it buries you. Only the endless run lets you ride it.
    const surge = !isRace() && height > SURGE_HEIGHT && gap < SURGE_GAP && this.cooldown <= 0 && player < this.trigger + CHASE_LEN - 420;
    // No riding it indoors: at the mouth of a cave it falls back behind you.
    this.under = !tunnelAt(player, 45) && (surfing || surge || (wasUnder && height > 0.3));
    if (this.under) {
      // Rush forward under the skier, then hold them near the front.
      this.distance += Math.min(player + SURF_LEAD - this.distance, SURGE_SPEED * dt);
    } else {
      if (wasUnder) {
        this.cooldown = 9;
        this.distance = Math.min(this.distance, player - 45);
      }
      // Close up at a run rather than jumping to the end of the leash.
      const lag = player - this.distance - this.leash;
      this.distance += (this.speed + Math.max(0, lag) * 1.6) * dt;
      this.distance = Math.max(this.distance, player - LOOSE - 10 - this.late - this.slack);
    }

    if (player > this.trigger + (isRace() ? Infinity : CHASE_LEN)) {
      this.active = this.under = false;
      this.wave++;
      return 'escaped';
    }
    if (last < FALL_TIME && this.time >= FALL_TIME) {
      this.dropBoulders();
      return 'impact';
    }
    return null;
  }

  private dropBoulders() {
    for (let i = 0; i < BOULDERS; i++) {
      const s = this.towerS - 25 + i * 11;
      const x = trackCenter(s) + (Math.random() - 0.5) * 26;
      const r = 1 + Math.random() * 1.1;
      this.boulders.push({
        id: `b${this.wave}:${i}`,
        type: 'rock',
        x,
        y: rimHeight(x, -s) + 16 + Math.random() * 14,
        z: -s,
        r,
        h: r * 2,
        scale: r,
        rot: Math.random() * 6,
        vx: (Math.random() - 0.5) * 5,
        vy: -4,
        vz: -6 - Math.random() * 8,
        spin: 0,
      });
    }
  }

  private stepBoulders(dt: number, player: number) {
    for (const b of this.boulders) {
      b.vy -= 20 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.spin += (Math.abs(b.vz) / b.r) * dt;
      const ground = rimHeight(b.x, b.z);
      if (b.y < ground) {
        b.y = ground;
        b.vy = Math.abs(b.vy) > 6 ? Math.abs(b.vy) * 0.35 : b.vz * 0.34;
        b.vz = Math.max(-19, b.vz - 5 * dt);
        // Roll back toward the middle of the valley.
        b.vx += (trackCenter(-b.z) - b.x) * 0.5 * dt;
      }
    }
    this.boulders = this.boulders.filter((b) => -b.z > player - 60 && -b.z < player + 700);
  }
}
