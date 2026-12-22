import type { SkiPhysics } from './SkiPhysics';

/** How far back a rewind takes you, in seconds of play. */
export const REWIND_BACK = 2.5;
/** Rewinds you get on the endless run. In a race the clock is the price, so there is no limit there. */
export const REWINDS = 3;
/** Seconds the tape takes to run back on screen. */
export const REWIND_SHOW = 0.75;
/** Seconds a rewind adds to the race clock, so it never beats getting straight back up. */
export const REWIND_FINE = 1;
const EVERY = 0.2; // seconds between snapshots
const KEEP = 9; // seconds of them

type State = Record<string, unknown>;

/** A moment of the run that can be gone back to. */
export interface Snap {
  time: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Safe to put you back here: on the snow, not on a cabin, not halfway through anything. */
  safe: boolean;
  state: State;
  /** Letters of T-A-L-O-N lit at the time. */
  letters: number;
}

const copy = (v: unknown): unknown => (v instanceof Set ? new Set(v) : v instanceof Map ? new Map(v) : Array.isArray(v) ? v.slice() : v && Object.getPrototypeOf(v) === Object.prototype ? { ...v } : v);

/** Everything the skier is, as plain values. Sets and lists are copied so later riding cannot change them. */
function freeze(p: SkiPhysics): State {
  const out: State = {};
  for (const [k, v] of Object.entries(p)) if (typeof v !== 'function') out[k] = copy(v);
  return out;
}

/** Put a frozen skier back. */
export function thaw(p: SkiPhysics, state: State): void {
  const into = p as unknown as State;
  for (const [k, v] of Object.entries(state)) into[k] = copy(v);
}

/** The last few seconds of the run, a snapshot every fifth of a second, for Riders Republic style rewinds. */
export class Tape {
  private snaps: Snap[] = [];
  private since = EVERY;
  /** Seconds of riding on this tape. It runs back with a rewind. */
  private clock = 0;

  clear() {
    this.snaps = [];
    this.since = EVERY;
    this.clock = 0;
  }

  record(dt: number, p: SkiPhysics, letters: number, flying: boolean) {
    this.clock += dt;
    const time = this.clock;
    this.since += dt;
    if (this.since < EVERY) return;
    this.since = 0;
    const safe = !p.dead && !p.cable && !p.move && p.surf <= 0 && p.hoverLeft <= 0 && (p.grounded || flying);
    this.snaps.push({ time, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, safe, state: freeze(p), letters });
    while (this.snaps.length && this.snaps[0]!.time < time - KEEP) this.snaps.shift();
  }

  /** Where a rewind would land: the newest safe moment at least REWIND_BACK seconds ago, or the oldest safe one there is. */
  target(): number {
    const now = this.clock;
    let best = -1;
    for (let i = 0; i < this.snaps.length; i++) {
      const s = this.snaps[i]!;
      if (!s.safe) continue;
      if (now - s.time >= REWIND_BACK) best = i;
      else if (best < 0) best = i;
    }
    // Something you could go back to that is worth going back for.
    if (best >= 0 && now - this.snaps[best]!.time < 1.5) return -1;
    return best;
  }

  get(i: number): Snap | undefined {
    return this.snaps[i];
  }

  /** The road back, newest first, ending at the target. */
  pathTo(i: number): Snap[] {
    return this.snaps.slice(i).reverse();
  }

  /** Back at a moment: everything after it never happened. */
  cut(i: number) {
    this.snaps.length = i + 1;
    this.clock = this.snaps[i]?.time ?? 0;
    this.since = 0;
  }
}
