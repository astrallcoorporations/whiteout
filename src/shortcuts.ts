/**
 * Hidden quicker lines on the endless run. Pure maths, like terrain.ts, so physics and bots can use it headless.
 *
 * Every act gets its own set, drawn from a seed, so no two acts ride the same and a daily seed can fix a whole run.
 * Each one is a branch: the run swings out wide (or winds through hairpins) while a narrow groomed lane holds a
 * straight line and rejoins it lower down. The lane is shorter, and riding it clean pays a speed surge, but every kind
 * asks for something first:
 *
 *   treeline  hold a straight line through the tree gaps while the run winds through hairpins
 *   kicker    hit the glinting kicker at the edge of the run and fly the rock band into a hidden gully
 *   cliff     take the forked lane and drop off the ledge while the run winds down the long way
 *   cave      carry enough speed to smash the ice curtain and ride the ice tube through the rock
 *
 * One tell everywhere: blue glinting ice posts mark a lane's mouth, and small blue shards mark its edges.
 * Nothing else in the game uses that look.
 */
import { ACT_LEN, halfAt, isRace, trackCenter, type Section } from './terrain';

export type RouteKind = 'treeline' | 'kicker' | 'cliff' | 'cave';

export interface Shortcut {
  id: string;
  act: number;
  kind: RouteKind;
  /** Where the run starts to swing away, and where it is back. */
  s0: number;
  s1: number;
  /** The way the run swings. The lane holds the other side. */
  side: 1 | -1;
  /** Metres the run swings away from the lane at most. */
  swing: number;
  /** Where the lane is clear of the run, and where it is back on it. */
  enter: number;
  exit: number;
  /** Kicker: the lip of the kicker that launches you over the rocks. */
  lip: number;
  /** Cliff: the edge of the drop, and how far the lane falls there. */
  ledge: number;
  deep: number;
  /** Cave: the ice curtain at the mouth, and the end of the roof. */
  curtain: number;
  caveEnd: number;
  /** Treeline: metres for a left and a right. */
  wave: number;
  /** In the canyon rather than out on the open hill. */
  canyon: boolean;
}

/** Half width of the groomed lane. */
export const LANE = 5;
/** Metres over which the lane's walls rise back to the hill. */
const LANE_WALL = 3.5;
/** The ice curtain only breaks for someone moving at least this fast (m/s). */
export const SMASH_SPEED = 27;
/** How high the cave roof is above its floor. */
export const CAVE_ROOF = 7.5;

// Where the slots sit within an act (metres from the start of the act). See terrain.ts for the rest of an act:
// the avalanche breaks at 70, the bridge and cable car at 330, the ridge at 620, the peak at 830, the canyon at 960
// and the tunnel at 1220.
const OPEN_FROM = 135;
const OPEN_TO = 315;
const CANYON_FROM = 935;
const CANYON_TO = 1125;

let routeSeed = 0;
const cache = new Map<number, Shortcut[]>();
const sections = new Map<number, Section[]>();
const fallBefore: number[] = [0];

/** Pick the set of lanes. The same seed always gives the same mountain, so a daily seed can drive it. */
export function seedRoutes(seed: number): void {
  if (seed === routeSeed) return;
  routeSeed = seed;
  cache.clear();
  sections.clear();
  fallBefore.length = 1;
}

export const routeSeedNow = () => routeSeed;

const hash = (n: number): number => {
  const v = Math.sin(n * 91.31 + 17.17 + routeSeed * 13.77) * 43758.5453;
  return v - Math.floor(v);
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const KINDS: RouteKind[] = ['treeline', 'kicker', 'cliff', 'cave'];

/** The kind in the open slot of an act. The first four teach one each, easiest first; then they mix, never twice running. */
function openKind(act: number): RouteKind {
  if (act < KINDS.length) return KINDS[act]!;
  const before = openKind(act - 1);
  const pick = KINDS.filter((k) => k !== before);
  return pick[Math.floor(hash(act * 3.7) * pick.length)]!;
}

function make(act: number, kind: RouteKind, from: number, to: number, canyon: boolean): Shortcut {
  const base = act * ACT_LEN;
  const s0 = base + from;
  const s1 = base + to;
  const side: 1 | -1 = hash(act * 5.1 + (canyon ? 9 : 0)) < 0.5 ? 1 : -1;
  const r: Shortcut = {
    id: `${act}${canyon ? 'c' : 'o'}`,
    act,
    kind,
    s0,
    s1,
    side,
    swing: kind === 'treeline' ? 25 + hash(act * 2.3) * 3 : canyon ? 22 : 26 + hash(act * 2.9) * 3,
    enter: s0,
    exit: s1,
    lip: -1,
    ledge: -1,
    deep: 0,
    curtain: -1,
    caveEnd: -1,
    wave: 120,
    canyon,
  };
  if (kind === 'treeline') {
    // One and a half hairpins: left, right, left.
    r.s1 = s0 + r.wave * 1.5;
    r.enter = s0 + 12;
    r.exit = r.s1 - 12;
  } else {
    // The lane is clear of the run where the swing has taken the run a lane's width past its own edge.
    r.enter = clearFrom(r, 1);
    r.exit = clearFrom(r, -1);
  }
  if (kind === 'kicker') {
    // The lip sits where the lane is still on the run, so the kicker is in plain sight of anyone who looks.
    r.lip = Math.round(swingFind(r, 12));
  } else if (kind === 'cliff') {
    r.ledge = r.enter + 6;
    r.deep = 10 + hash(act * 7.3) * 4;
  } else if (kind === 'cave') {
    r.curtain = r.enter + 2;
    r.caveEnd = r.exit - 4;
  }
  return r;
}

/** Shape of the swing, 0..1: eases out over the first stretch, holds, and eases back in. */
function bulge(r: Shortcut, s: number): number {
  const ease = Math.min(50, (r.s1 - r.s0) * 0.3);
  return smooth(r.s0, r.s0 + ease, s) * (1 - smooth(r.s1 - ease, r.s1, s));
}

/** First s, from either end, where the swing reaches `need` metres. */
function swingFind(r: Shortcut, need: number): number {
  for (let s = r.s0; s < r.s1; s += 0.5) if (Math.abs(swingOf(r, s)) >= need) return s;
  return (r.s0 + r.s1) / 2;
}

function clearFrom(r: Shortcut, dir: 1 | -1): number {
  // The run's own half width here is 16, less in the canyon. Assume the worst so the lane is truly clear.
  const need = (r.canyon ? 10 : 16) + LANE + 1;
  if (dir > 0) return swingFind(r, need);
  for (let s = r.s1; s > r.s0; s -= 0.5) if (Math.abs(swingOf(r, s)) >= need) return s;
  return (r.s0 + r.s1) / 2;
}

/** How far the run is pushed sideways from the lane at `s`. */
function swingOf(r: Shortcut, s: number): number {
  if (s <= r.s0 || s >= r.s1) return 0;
  if (r.kind === 'treeline') {
    const ease = smooth(r.s0, r.s0 + 30, s) * (1 - smooth(r.s1 - 30, r.s1, s));
    return r.side * r.swing * Math.sin(((s - r.s0) / r.wave) * Math.PI * 2) * ease;
  }
  return r.side * r.swing * bulge(r, s);
}

/** The lanes of one act, made once and kept. */
export function routesOf(act: number): Shortcut[] {
  if (act < 0) return [];
  let list = cache.get(act);
  if (list) return list;
  list = [];
  const kind = openKind(act);
  list.push(make(act, kind, OPEN_FROM, OPEN_TO, false));
  // An ice tube through the canyon wall on most acts, but never two caves in one act.
  if (kind !== 'cave' && act >= 1 && (act === 1 || hash(act * 11.3) < 0.65))
    list.push(make(act, 'cave', CANYON_FROM, CANYON_TO, true));
  cache.set(act, list);
  return list;
}

/** The lane whose stretch of run covers `s`, give or take a margin. Never on a race. */
export function routeAt(s: number, before = 0, after = before): Shortcut | null {
  if (isRace()) return null;
  const act = Math.floor(s / ACT_LEN);
  if (act < 0) return null;
  for (const r of routesOf(act)) if (s > r.s0 - before && s < r.s1 + after) return r;
  return null;
}

/** Every lane touching a stretch of the run, for building scenery. */
export function routesBetween(from: number, to: number): Shortcut[] {
  if (isRace()) return [];
  const out: Shortcut[] = [];
  for (let act = Math.max(0, Math.floor(from / ACT_LEN)); act * ACT_LEN < to; act++) {
    for (const r of routesOf(act)) if (r.s1 > from && r.s0 < to) out.push(r);
  }
  return out;
}

/** Sideways push the lanes give the run. Called from trackCenter, so it must never call it back. */
export function routeSwing(s: number): number {
  const r = routeAt(s);
  return r ? swingOf(r, s) : 0;
}

/** Middle of the lane at `s`. */
export function laneX(r: Shortcut, s: number): number {
  return trackCenter(s) - swingOf(r, s);
}

/** The hairpins of a treeline lane, so the run's bends behave like any others: banked, signed, and slow. */
export function routeSections(act: number): Section[] {
  if (act < 0) return [];
  let list = sections.get(act);
  if (!list) {
    list = routesOf(act)
      .filter((r) => r.kind === 'treeline')
      .map(
        (r) =>
          ({
            type: 'bends',
            s: r.s0,
            len: r.s1 - r.s0,
            side: r.side,
            swing: 0,
            soft: true,
          }) as Section,
      );
    sections.set(act, list);
  }
  return list;
}

/** 0..1: how much of the groomed lane is under (x, s). */
export function laneMask(x: number, s: number, r: Shortcut | null = routeAt(s)): number {
  if (!r || s <= r.s0 || s >= r.s1) return 0;
  const d = Math.abs(x - laneX(r, s));
  return 1 - smooth(LANE, LANE + LANE_WALL, d);
}

/** Standing on the lane itself, out where it has left the run. On the run, you are on the run. */
export function onLane(x: number, s: number): Shortcut | null {
  const r = routeAt(s);
  if (!r || s < r.enter - 25 || s > r.exit + 25) return null;
  if (Math.abs(x - trackCenter(s)) < halfAt(s) + 0.5) return null;
  return laneMask(x, s, r) > 0.5 ? r : null;
}

/** Metres the lane runs out from the middle of the run here, plus room to ride its far side. */
export function routeRoom(s: number): number {
  const r = routeAt(s);
  return r ? Math.abs(swingOf(r, s)) + LANE + 1.5 : 0;
}

/** Total extra fall the run has taken by `s`, from every cliff lane so far. */
export function routeFall(s: number): number {
  if (isRace() || s <= 0) return 0;
  const act = Math.floor(s / ACT_LEN);
  while (fallBefore.length <= act) {
    const k = fallBefore.length - 1;
    const cliff = routesOf(k).find((r) => r.kind === 'cliff');
    fallBefore.push(fallBefore[k]! + (cliff ? cliff.deep : 0));
  }
  const cliff = routesOf(act).find((r) => r.kind === 'cliff');
  return fallBefore[act]! + (cliff ? cliff.deep * runFall(cliff, s) : 0);
}

/** 0..1 of a cliff lane's drop that the run has taken by `s`. It goes down steeper and longer than usual. */
const runFall = (r: Shortcut, s: number) => smooth(r.ledge, r.exit, s);
/** 0..1 of the drop the lane has taken: all of it, at once, off the ledge. */
const laneFall = (r: Shortcut, s: number) => smooth(r.ledge, r.ledge + 4, s);

/**
 * Height the lane adds to the hill at (x, s), beyond grooming the bank flat: the wall between lane and run, the rock
 * band a kicker throws you over, and a cliff lane's drop.
 */
export function routeRelief(x: number, s: number, r: Shortcut | null = routeAt(s)): number {
  if (!r || s <= r.s0 || s >= r.s1) return 0;
  let y = 0;
  const middle = trackCenter(s);
  const away = swingOf(r, s);
  const toward = away > 0 ? -1 : 1;
  const o = (x - middle) * toward; // metres out from the middle of the run toward the lane
  const reach = Math.abs(away);
  const half = halfAt(s);

  // The wall between run and lane: a rock spine in a cave, a low treed hump elsewhere.
  const a = half + 1.2;
  const b = reach - LANE - 1.2;
  if (r.kind !== 'treeline' && b - a > 2 && o > a && o < b) {
    const tall = r.kind === 'cave' ? (r.canyon ? 8 : 10) : 3.2;
    const along = smooth(r.enter - 6, r.enter + 10, s) * (1 - smooth(r.exit - 10, r.exit + 6, s));
    y += tall * Math.sin(((o - a) / (b - a)) * Math.PI) * along;
  }

  // A kicker lane's mouth is choked with boulders: fly them or go round.
  if (r.kind === 'kicker') {
    const from = r.lip + 10;
    const to = r.lip + 28;
    if (s > from && s < to && o > half + 1) {
      const across = 1 - smooth(LANE + 1, LANE + 3.5, Math.abs(x - laneX(r, s)));
      y +=
        2.4 *
        Math.sin(((s - from) / (to - from)) * Math.PI) *
        across *
        smooth(half + 1, half + 3, o);
    }
  }

  // A cliff lane falls all at once while the run takes the long way down.
  if (r.kind === 'cliff') y -= r.deep * (laneFall(r, s) - runFall(r, s)) * laneMask(x, s, r);
  return y;
}

/** Ice under the cave's roof. */
export function routeIce(x: number, s: number): boolean {
  const r = routeAt(s);
  return (
    !!r && r.kind === 'cave' && s > r.curtain - 2 && s < r.caveEnd + 6 && laneMask(x, s, r) > 0.5
  );
}

/** The rough rock band in a kicker lane's mouth: deep snow and boulders for anyone who rides into it. */
export function inRockBand(x: number, s: number): boolean {
  const r = routeAt(s);
  if (!r || r.kind !== 'kicker' || s < r.lip + 10 || s > r.lip + 28) return false;
  const o = (x - trackCenter(s)) * (swingOf(r, s) > 0 ? -1 : 1);
  return o > halfAt(s) + 1 && Math.abs(x - laneX(r, s)) < LANE + 2;
}

export const KICKER_LEN = 16;
export const KICKER_HEIGHT = 3.3;

/** Height of a kicker lane's kicker at (x, s), or 0. */
export function kickerHeight(x: number, s: number): number {
  const r = routeAt(s);
  if (!r || r.kind !== 'kicker') return 0;
  const u = (s - (r.lip - KICKER_LEN)) / KICKER_LEN;
  if (u < 0 || u > 1) return 0;
  const side = 1 - smooth(4.5, 6, Math.abs(x - laneX(r, r.lip)));
  return side > 0 ? KICKER_HEIGHT * u * u * side : 0;
}

/** Just gone off a cliff lane's ledge, so the legs let the hill go. */
export function offLedge(x: number, s: number): boolean {
  const r = routeAt(s);
  return (
    !!r && r.kind === 'cliff' && s > r.ledge - 1 && s < r.ledge + 10 && laneMask(x, s, r) > 0.4
  );
}

/** Floor of the lane at `s` (its middle), for building scenery on it. */
export function laneFloor(r: Shortcut, s: number, rim: (x: number, z: number) => number): number {
  const x = laneX(r, s);
  return rim(x, -s);
}

/** Spots for boost snow down the floor of each lane, as top edges in metres down the hill. */
function padSpots(r: Shortcut): number[] {
  const out: number[] = [];
  const along = (u: number) => r.enter + (r.exit - r.enter) * u;
  if (r.kind === 'treeline') {
    // In each tree gap, where the lane is out on its own through the bank.
    for (let s = r.s0 + 20; s < r.s1 - 20; s += 1) {
      const apart = Math.abs(swingOf(r, s)) > 20;
      if (apart && (out.length === 0 || s - out[out.length - 1]! > 50)) out.push(s);
    }
  } else if (r.kind === 'kicker') {
    // Past where a good flight lands, so the landing carries on into them.
    for (const u of [0.62, 0.82]) out.push(Math.max(r.lip + 75, along(u)));
  } else if (r.kind === 'cliff') {
    // On the gully floor once the drop has landed you.
    for (const u of [0.5, 0.75]) out.push(Math.max(r.ledge + 45, along(u)));
  } else {
    // Down the ice under the roof: the quickest line in the game.
    for (const u of [0.35, 0.7]) out.push(Math.max(r.curtain + 14, along(u)));
  }
  return out.filter((s, i, a) => s < r.exit - 10 && (i === 0 || s - a[i - 1]! > 12));
}

/** Boost snow in the lanes whose streaks start in a chunk, in the shape the boost snow module takes. */
export function lanePads(
  chunk: number,
  len: number,
  power: number,
): { id: string; s: number; x: number; power: number }[] {
  const out: { id: string; s: number; x: number; power: number }[] = [];
  const from = chunk * len;
  for (const r of routesBetween(from - 400, from + len + 400)) {
    padSpots(r).forEach((s, i) => {
      if (s >= from && s < from + len)
        out.push({ id: `route${r.id}:${i}`, s, x: laneX(r, s + 4), power });
    });
  }
  return out;
}
