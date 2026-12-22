import type { SkiPhysics } from './SkiPhysics';
import { sectionsBetween, type Section } from './terrain';

/**
 * The game's signature moment. At a chasm the eagle comes down low over you with its talons out. Press jump as you
 * reach the lip and you are carried over; let go when you like, or it drops you on the far side. Miss it and it is the
 * rope bridge, or a very long jump.
 */

/** Metres before the lip that the eagle is called down. */
const CALL = 170;
/** The reach: from this far before the lip to this far past it, a press grabs instead of jumping. */
const REACH_FROM = 34;
const REACH_TO = 7;
/** A press this close to the lip is a perfect grab. On a phone the window is wider. */
const PERFECT_FROM = 14;
const PERFECT_TO = 1;
/** It sets you down this far past the far lip unless you let go first. */
const DROP_PAST = 10;
const MOST_TOW = 5;
/** Speed it carries you at, at least, and on top of what you had. */
const TOW_FLOOR = 46;
const TOW_GAIN = 8;
const PERFECT_GAIN = 15;

export type TalonEvent =
  | { type: 'call'; chasm: Section; arrive: number }
  | { type: 'reach'; chasm: Section }
  | { type: 'grab'; chasm: Section; perfect: boolean }
  | { type: 'miss'; chasm: Section }
  | { type: 'letGo'; chasm: Section; early: boolean }
  | { type: 'over'; chasm: Section; points: number; perfect: boolean };

export class TalonRun {
  /** Wider timing on a touch screen. */
  wide = false;
  private chasm: Section | null = null;
  private phase: 'idle' | 'called' | 'towing' | 'falling' = 'idle';
  private perfect = false;
  private reached = false;
  private seen = new Set<number>();

  /** The eagle is down for you or carrying you: keep everything else that wants it out of the way. */
  get busy(): boolean {
    return this.phase === 'called' || this.phase === 'towing';
  }

  /** In reach of the talons right now: a press grabs. */
  canGrab(me: SkiPhysics): boolean {
    if (this.phase !== 'called' || !this.chasm || me.dead) return false;
    const d = me.distance - this.chasm.s;
    return d > -REACH_FROM * (this.wide ? 1.3 : 1) && d < REACH_TO * (this.wide ? 1.5 : 1);
  }

  /** The eagle could not come: this chasm is the bridge or nothing. */
  cancel() {
    if (this.phase === 'called') this.phase = 'idle';
  }

  /** Back on your feet, or back in time. Whatever was going on with the eagle is over, and chasms still ahead get it again. */
  recover(s: number) {
    this.phase = 'idle';
    this.chasm = null;
    this.perfect = this.reached = false;
    for (const at of this.seen) if (at > s) this.seen.delete(at);
  }

  reset() {
    this.chasm = null;
    this.phase = 'idle';
    this.perfect = this.reached = false;
    this.seen.clear();
  }

  /**
   * Called before the physics step with this step's jump press. Returns true when the press was a grab, so it must not
   * also be a jump.
   */
  press(me: SkiPhysics, jump: boolean, out: TalonEvent[]): boolean {
    if (this.phase === 'towing' && jump && me.towed && me.towed.time > 0.35) {
      me.letGo();
      this.phase = 'falling';
      out.push({ type: 'letGo', chasm: this.chasm!, early: me.distance < this.chasm!.s + this.chasm!.len });
      return true;
    }
    if (!jump || !this.canGrab(me)) return false;
    const d = me.distance - this.chasm!.s;
    const wide = this.wide ? 1.6 : 1;
    this.perfect = d > -PERFECT_FROM * wide && d < PERFECT_TO * wide;
    me.grab(Math.max(TOW_FLOOR, me.speed + (this.perfect ? PERFECT_GAIN : TOW_GAIN)));
    // On a cable car there is nothing free to grab with.
    if (!me.towed) return false;
    this.phase = 'towing';
    out.push({ type: 'grab', chasm: this.chasm!, perfect: this.perfect });
    return true;
  }

  /** Called after the physics step. */
  step(me: SkiPhysics): TalonEvent[] {
    const out: TalonEvent[] = [];
    const s = me.distance;
    if (this.phase === 'idle') {
      if (me.dead || me.towed) return out;
      for (const x of sectionsBetween(s, s + CALL)) {
        if (x.type !== 'chasm' || this.seen.has(x.s) || s > x.s - REACH_FROM) continue;
        this.seen.add(x.s);
        this.chasm = x;
        this.phase = 'called';
        this.reached = false;
        out.push({ type: 'call', chasm: x, arrive: Math.max(0.6, (x.s - PERFECT_FROM - s) / Math.max(15, me.speed)) });
        break;
      }
      return out;
    }
    const k = this.chasm!;
    if (this.phase === 'called') {
      if (me.dead) {
        this.phase = 'idle';
        out.push({ type: 'miss', chasm: k });
      } else if (this.canGrab(me) && !this.reached) {
        this.reached = true;
        out.push({ type: 'reach', chasm: k });
      } else if (s > k.s + REACH_TO * (this.wide ? 1.5 : 1)) {
        this.phase = 'idle';
        out.push({ type: 'miss', chasm: k });
      }
      return out;
    }
    if (this.phase === 'towing') {
      if (me.dead || !me.towed) {
        this.phase = 'idle';
        return out;
      }
      if (me.towed && (s > k.s + k.len + DROP_PAST || me.towed.time > MOST_TOW)) {
        me.letGo();
        this.phase = 'falling';
        out.push({ type: 'letGo', chasm: k, early: false });
      }
      return out;
    }
    // Falling: the far side, or the bottom of the chasm.
    if (me.dead) this.phase = 'idle';
    else if (me.grounded) {
      this.phase = 'idle';
      const points = this.perfect ? 1500 : 900;
      me.points += points;
      me.surge(this.perfect ? 12 : 7);
      me.addRage(this.perfect ? 0.3 : 0.18);
      out.push({ type: 'over', chasm: k, points, perfect: this.perfect });
    }
    return out;
  }
}
