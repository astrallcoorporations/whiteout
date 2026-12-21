import { addPadSource, clearPads, LANE_POWER } from './boostSnow';
import { CHUNK_LEN, isRace } from './terrain';
import {
  LANE,
  SMASH_SPEED,
  lanePads,
  laneX,
  routeAt,
  seedRoutes,
  type RouteKind,
  type Shortcut,
} from './shortcuts';
import type { SkiPhysics } from './SkiPhysics';

export type RouteEvent =
  | { type: 'hint'; route: Shortcut }
  | { type: 'smash'; route: Shortcut }
  | { type: 'bounce'; route: Shortcut }
  | { type: 'taken'; route: Shortcut; points: number; streak: number }
  | { type: 'missed'; route: Shortcut };

/** What each kind is called when you ride it, what it pays, and the line that points it out the first time. */
export const ROUTE_INFO: Record<
  RouteKind,
  { name: string; points: number; hint: string; how: string }
> = {
  treeline: {
    name: 'Treeline cut',
    points: 500,
    hint: 'Hidden line',
    how: 'Straight through the blue gaps',
  },
  kicker: { name: 'Sky line', points: 800, hint: 'Blue kicker', how: 'Hit it and fly the rocks' },
  cliff: {
    name: 'Ledge drop',
    points: 800,
    hint: 'Hidden line',
    how: 'Take the blue lane off the ledge',
  },
  cave: {
    name: 'Ice tube',
    points: 1000,
    hint: 'Ice curtain',
    how: 'Hit it fast to break through',
  },
};

// Boost snow down the floor of every hidden lane, with the same look, feel and push as everywhere else.
addPadSource((chunk) => lanePads(chunk, CHUNK_LEN, LANE_POWER));

/** Lay out a run's lanes from a seed (a daily seed, say). Boost snow follows the lanes. */
export function seedRun(seed: number): void {
  seedRoutes(seed);
  clearPads();
}

/** Ride most of the lane and it counts. */
const NEED = 0.75;

/** Seen once per visit, so the hint is a teacher, not a nag. */
const hinted = new Set<RouteKind>();

/**
 * Keeps score of the hidden lanes on one endless run: smashing curtains, riding lanes, and the streak for taking one
 * after another without missing any.
 */
export class RouteRun {
  streak = 0;
  readonly smashed = new Set<string>();
  private ridden = new Map<string, number>();
  private settled = new Set<string>();
  private last = 0;

  reset() {
    this.streak = 0;
    this.smashed.clear();
    this.ridden.clear();
    this.settled.clear();
    this.last = 0;
  }

  step(me: SkiPhysics): RouteEvent[] {
    const out: RouteEvent[] = [];
    if (isRace() || me.dead) return out;
    const s = me.distance;
    const before = this.last;
    this.last = s;
    const ds = Math.max(0, s - before);

    const ahead = routeAt(s, 150, 0);
    if (ahead && s < ahead.enter && !hinted.has(ahead.kind) && s > ahead.s0 - 140) {
      hinted.add(ahead.kind);
      out.push({ type: 'hint', route: ahead });
    }

    const r = routeAt(s);
    if (!r) return out;

    // The ice curtain: break it at speed, or bounce off it.
    if (
      r.kind === 'cave' &&
      !this.smashed.has(r.id) &&
      before < r.curtain + 0.6 &&
      s >= r.curtain + 0.6
    ) {
      if (Math.abs(me.x - laneX(r, s)) < LANE + 1.2) {
        if (me.speed >= SMASH_SPEED || me.rageTime > 0 || me.ramming) {
          this.smashed.add(r.id);
          out.push({ type: 'smash', route: r });
        } else {
          me.z = -(r.curtain - 0.6);
          me.vz = 2;
          me.vx *= 0.3;
          this.last = r.curtain - 0.6;
          out.push({ type: 'bounce', route: r });
          return out;
        }
      }
    }

    // Held the lane's line, on the snow or in the air over it. Through hairpins that means straight across the run too.
    if (
      s >= r.enter &&
      s <= r.exit &&
      Math.abs(me.x - laneX(r, s)) < LANE + 1.5 &&
      (r.kind !== 'cave' || this.smashed.has(r.id))
    ) {
      this.ridden.set(r.id, (this.ridden.get(r.id) ?? 0) + ds);
    }
    if (s > r.exit + 2 && !this.settled.has(r.id)) {
      this.settled.add(r.id);
      const got = (this.ridden.get(r.id) ?? 0) >= (r.exit - r.enter) * NEED;
      if (got) {
        this.streak++;
        const points = Math.round(ROUTE_INFO[r.kind].points * (1 + 0.5 * (this.streak - 1)));
        out.push({ type: 'taken', route: r, points, streak: this.streak });
      } else {
        this.streak = 0;
        out.push({ type: 'missed', route: r });
      }
    }
    return out;
  }
}
