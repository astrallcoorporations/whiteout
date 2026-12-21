/**
 * The mountain as pure maths. No Three.js here, so physics and bots can run headless.
 * Downhill is -Z. `s` is distance travelled downhill (s = -z). +X is the rider's right.
 *
 * Heights, from simplest to fullest:
 *   rimHeight     smooth snow, as if crevasses and ramps did not exist
 *   baseHeight    rim with crevasses cut out (what the terrain mesh draws)
 *   surfaceHeight rim plus ramps (used for slopes and height above the run)
 *   height        everything solid, including bridges (used for contact)
 */
export const CHUNK_LEN = 60;
export const TRACK_HALF = 16;

const FIRST_FEATURE = 120;
const FEATURE_SPACING = 115;
/** One loop of the course. Each slot teaches or tests something different. */
const PATTERN = ['ramp', 'gates', 'logs', 'bigRamp', 'gates', 'ramp', 'crevasse', 'gates'] as const;

export const CREVASSE_LEN = 25;
export const CREVASSE_WALL = 2.5; // matches the terrain row spacing, so mesh and physics agree
const CREVASSE_DEPTH = 26;
export const BRIDGE_HALF = 2.7;
export const GATE_HALF = 3.6;

export type FeatureType = (typeof PATTERN)[number] | 'none';

/**
 * Each act: ride, the mountain collapses (TRIGGER), the avalanche chases you into a tunnel, and you
 * come out in a new zone. Act n is offset by n * ACT_LEN.
 */
export const ACT_LEN = 1450;
export const FIRST_TRIGGER = 70;
export const CHASE_LEN = 1150;
export const TUNNEL_LEN = 260;
export const TUNNEL_HALF = 22; // half width you can ride
export const TUNNEL_ROOF = 13; // ceiling height above the run

export interface Tunnel {
  act: number;
  start: number;
  end: number;
}

export function tunnelOf(act: number): Tunnel {
  // Races have no tunnels. Keep them over the horizon.
  const start = isRace() ? 1e9 + act * ACT_LEN : FIRST_TRIGGER + CHASE_LEN + act * ACT_LEN;
  return { act, start, end: start + TUNNEL_LEN };
}

/** The tunnel covering `s`, optionally widened at both ends. */
export function tunnelAt(s: number, margin = 0): Tunnel | null {
  if (isRace()) return null;
  const t = tunnelOf(Math.max(0, Math.round((s - tunnelOf(0).start - TUNNEL_LEN / 2) / ACT_LEN)));
  return s > t.start - margin && s < t.end + margin ? t : null;
}

/** Which world `s` is in. Changes halfway through each tunnel. */
export function zoneAt(s: number): number {
  if (isRace()) return course.zone;
  return Math.max(0, Math.floor((s - (tunnelOf(0).start + TUNNEL_LEN / 2)) / ACT_LEN) + 1);
}

export interface Ramp {
  id: number;
  x: number;
  lip: number; // s of the take-off edge
  len: number;
  height: number;
  big: boolean;
}

export interface Crevasse {
  id: number;
  start: number;
  end: number;
  bridgeX: number;
  /** A broken bridge has lost its middle, so it only shortens the jump. */
  broken: boolean;
}

export interface Gate {
  id: string;
  s: number;
  x: number;
}

export interface Obstacle {
  id: string;
  type: 'tree' | 'rock' | 'log';
  x: number;
  y: number;
  z: number;
  r: number; // collision radius, or half the length for a log
  h: number; // collision height
  scale: number;
  rot: number; // heading, or sideways tilt for a log
}

export interface Course {
  id: string;
  seed: number;
  zone: number;
  bend: number; // how twisty
  hazard: number; // how many trees and rocks stand on the run
  /** Flown from start to finish on the glider, for rings. */
  flying?: boolean;
  /** The eagle hunts you from the top to the bottom. */
  hunt?: boolean;
  length: number; // metres to the finish, Infinity for the endless run
  slideAt: number | null; // where the avalanche breaks loose in a race
  slidePace: number; // its opening speed in a race
  peaks: number[]; // where a mountain bursts up out of the run (one every act on the endless run)
  /** Stretches with a character of their own, in order. */
  sections: Section[];
  /** Which built features turn up between them. */
  mix: FeatureType[];
}

export interface Section {
  /** leap: a sheer cliff right across the run. Fly, or fall.
   *  routes: the floor plunges away under a high bridge, with a cable car running down the other side.
   *  split: a rock ridge forks the run. ice: no grip. canyon: walls close in. drop: the floor falls away.
   *  lake: the run opens onto a wide frozen lake that lies almost flat. Glass ice from shore to shore. */
  type: 'leap' | 'routes' | 'split' | 'ice' | 'canyon' | 'drop' | 'chicane' | 'bends' | 'lake';
  s: number;
  len: number;
  /** For a split, the side the gold line takes. For bends, the way the first one goes. */
  side?: 1 | -1;
  /** Metres a drop falls. */
  deep?: number;
}

const EVERYTHING: FeatureType[] = ['ramp', 'bigRamp', 'logs', 'crevasse', 'gates'];

/** The endless run repeats this set in every act. */
const ACT_SECTIONS: Section[] = [
  { type: 'routes', s: 330, len: 190, side: -1, deep: 24 },
  { type: 'split', s: 620, len: 100, side: 1 },
  { type: 'canyon', s: 960, len: 140 },
];

/** The endless run: avalanche on your heels, a tunnel and a new world every act. */
export const OUTRUN: Course = { id: 'outrun', seed: 0, zone: 0, bend: 1, hazard: 1, length: Infinity, slideAt: null, slidePace: 0, peaks: [], sections: [], mix: EVERYTHING };

export let course: Course = OUTRUN;
export const isRace = () => course.length !== Infinity;

/** Switch mountains. Everything below is a pure function of the course, so only caches need clearing. */
export function setCourse(next: Course): void {
  course = next;
  for (const cache of [ramps, crevasses, chunks, golds]) cache.clear();
  risen.clear();
}

const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7 + course.seed * 17.31) * 43758.5453;
  return v - Math.floor(v);
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export interface Peak {
  s: number; // the lip at the summit
  x: number;
}

export const PEAK_HEIGHT = 12;
export const PEAK_RUN = 42; // length of the face you ski up
const PEAK_BACK = 11;
/** How far each peak has risen, 0..1, by the position of its summit. */
export const risen = new Map<number, number>();

/** The surprise peak within reach of `s`, if there is one. */
export function peakNear(s: number, ahead = 0, behind = 0): Peak | null {
  const list = isRace() ? course.peaks : [Math.max(0, Math.round((s - 830) / ACT_LEN)) * ACT_LEN + 830];
  for (const at of list) if (s > at - PEAK_RUN - ahead && s < at + PEAK_BACK + behind) return { s: at, x: trackCenter(at) };
  return null;
}

/** Shape of a fully risen peak above the snow: a long ski-able face, steep flanks and a sheer back. */
export function peakShape(x: number, s: number): number {
  const p = peakNear(s);
  if (!p) return 0;
  const u = (s - p.s + PEAK_RUN) / PEAK_RUN;
  const v = (s - p.s) / PEAK_BACK;
  const along = v <= 0 ? u * u : (1 - v) * (1 - v);
  return PEAK_HEIGHT * along * (1 - smooth(5, 12, Math.abs(x - p.x)));
}

/** Long sweepers with tighter S-bends on top. */
/** Sections of one kind that touch `s`, give or take a margin. */
export function sectionAt(type: Section['type'], s: number, before = 0, after = before, on: Course = course): Section | null {
  if (on.length !== Infinity) {
    for (const x of on.sections) if (x.type === type && s > x.s - before && s < x.s + x.len + after) return x;
    return null;
  }
  for (const x of ACT_SECTIONS) {
    if (x.type !== type) continue;
    const act = Math.max(0, Math.floor((s - x.s + before) / ACT_LEN));
    const at = x.s + act * ACT_LEN;
    if (s > at - before && s < at + x.len + after) return { ...x, s: at };
  }
  return null;
}

/** Every section between two points, for building the scenery. */
export function sectionsBetween(from: number, to: number): Section[] {
  if (isRace()) return course.sections.filter((x) => x.s + x.len > from && x.s < to);
  const out: Section[] = [];
  for (let act = Math.max(0, Math.floor(from / ACT_LEN) - 1); act * ACT_LEN < to; act++) {
    for (const x of ACT_SECTIONS) {
      const s = x.s + act * ACT_LEN;
      if (s + x.len > from && s < to) out.push({ ...x, s });
    }
  }
  return out;
}

/** 0..1..0 across a section, easing over `edge` metres at each end. */
const within = (x: Section, s: number, edge: number) => smooth(x.s, x.s + edge, s) * (1 - smooth(x.s + x.len - edge, x.s + x.len, s));

/** Height the mountain gives back over frozen lakes behind you, because a lake falls less than the slope around it. */
function lakeLift(s: number): number {
  if (!isRace()) return 0;
  let y = 0;
  for (const k of course.sections) {
    if (k.type !== 'lake' || s <= k.s) continue;
    // The integral of `within` from the lake's start to s, worked out exactly: smoothstep in, flat middle, smoothstep out.
    const a = k.s;
    const b = k.s + k.len;
    const e = Math.min(LAKE_EDGE, k.len / 2);
    const u1 = clamp01((s - a) / e);
    const u2 = clamp01((s - (b - e)) / e);
    const f = (u: number) => u * u * u - (u * u * u * u) / 2;
    y += LAKE_SLOPE * (e * f(u1) + Math.max(0, Math.min(s, b - e) - (a + e)) + e * (u2 - f(u2)));
  }
  return y;
}

const DROP = 15; // metres of extra fall in a drop
const CLIFF = 24; // metres along the run from the edge of a leap to the foot of it
const PLUNGE = 68; // metres the steep way down takes to fall

/** Share of a section's extra fall behind you by `s`. */
const fallBy = (x: Section, s: number) => (x.type === 'leap' ? smooth(x.s, x.s + CLIFF, s) : x.type === 'routes' ? smooth(x.s + 8, x.s + 8 + PLUNGE, s) : smooth(x.s, x.s + x.len, s));

/** Total extra fall so far. */
function fallen(s: number): number {
  if (isRace()) {
    let y = 0;
    for (const x of course.sections) if (x.type === 'drop' || x.type === 'routes' || x.type === 'leap') y += (x.deep ?? DROP) * fallBy(x, s);
    return y;
  }
  const d = ACT_SECTIONS[0]!;
  const act = Math.floor((s - d.s) / ACT_LEN);
  return act < 0 ? 0 : (d.deep ?? DROP) * (act + fallBy(d, s - act * ACT_LEN));
}

/** 0..1: how far the canyon walls have closed in. */
export function canyonAt(s: number): number {
  const c = sectionAt('canyon', s);
  return c ? within(c, s, 35) : 0;
}

/** Half width of the groomed run. Measured straight across, so it opens out where the run turns sideways. */
export const halfAt = (s: number): number => {
  const wide = sectionAt('bends', s) ? Math.hypot(1, (trackCenter(s + 2) - trackCenter(s - 2)) / 4) : 1;
  return Math.max((TRACK_HALF - 6.5 * canyonAt(s)) * Math.min(1.5, wide), lakeShore(s) + 2.5);
};

/** Top speed, in m/s, that holds the line through hairpins. */
export const BEND_SPEED = 31;
const BEND_WAVE = 120; // metres for a left and a right
const BEND_SWING = 23;

/** Hairpins at `s` or starting within `ahead` metres. */
export const bendsNear = (s: number, ahead = 0): Section | null => sectionAt('bends', s, ahead, 0);

export const ICE_HALF = 12;

export function onIce(x: number, s: number): boolean {
  const off = Math.abs(x - trackCenter(s));
  return (sectionAt('ice', s) !== null && off < ICE_HALF) || off < lakeShore(s) - 0.4;
}

/** Half width of a frozen lake's ice at its widest. */
export const LAKE_HALF = 30;
/** Metres the shore takes to open out at each end of a lake. */
export const LAKE_EDGE = 45;
/** How much less a lake falls per metre than the mountain around it. The ice reads flat, but you keep rolling. */
const LAKE_SLOPE = 0.2;

/** 0..1..0 along a frozen lake: how far its shores have opened out. */
export function lakeAt(s: number): number {
  const k = sectionAt('lake', s);
  return k ? within(k, s, Math.min(LAKE_EDGE, k.len / 2)) : 0;
}

/** Half width of the lake ice at `s`, measured from the middle of the run. 0 away from a lake. */
export function lakeShore(s: number): number {
  const w = lakeAt(s);
  return w > 0 ? LAKE_HALF * Math.sqrt(w) : 0;
}

export const RIDGE_HALF = 4.6;
const RIDGE_HEIGHT = 5.5;

/** The rock ridge down the middle of a split. */
export function ridgeShape(x: number, s: number): number {
  const r = sectionAt('split', s);
  if (!r) return 0;
  return RIDGE_HEIGHT * within(r, s, 16) * (1 - smooth(1.2, RIDGE_HALF, Math.abs(x - trackCenter(s))));
}

/** Where the gold lane of a split runs, measured from the middle. */
const LANE = 9;

export function trackCenter(s: number, on: Course = course): number {
  const p = on.seed * 1.9;
  let x = (30 * Math.sin(s / 165 + p) + 9 * Math.sin(s / 61 + p * 2)) * on.bend * smooth(0, 200, s);
  const c = sectionAt('chicane', s, 0, 0, on);
  if (c) x += 5.5 * Math.sin(((s - c.s) / 70) * Math.PI * 2) * within(c, s, 25);
  const b = sectionAt('bends', s, 0, 0, on);
  if (b) x += (b.side ?? 1) * BEND_SWING * Math.sin(((s - b.s) / BEND_WAVE) * Math.PI * 2) * within(b, s, 30);
  return x;
}

/** Bends are banked toward the inside, like a bobsleigh run. */
function banking(s: number): number {
  const k = trackCenter(s + 12) - 2 * trackCenter(s) + trackCenter(s - 12);
  const most = sectionAt('bends', s) ? 0.3 : 0.16;
  return Math.max(-most, Math.min(most, (-k / 144) * 34));
}

export const featureStart = (id: number) => FIRST_FEATURE + id * FEATURE_SPACING;

export function featureType(id: number): FeatureType {
  const start = featureStart(id);
  // Leave a clean run to the line.
  if (start + 60 > course.length) return 'none';
  // Nothing is built in a tunnel, at its mouth, or where you would land on its exit.
  if (peakNear(start + 40, 80, 130)) return 'none';
  if (sectionAt('routes', start + 35, 70, 120) || sectionAt('leap', start + 35, 75, 30)) return 'none';
  for (const type of ['split', 'ice', 'canyon', 'drop', 'chicane', 'bends', 'lake'] as const) if (sectionAt(type, start + 35, 65, type === 'drop' ? 110 : 70)) return 'none';
  for (const s of [start - 30, start + 50, start + FEATURE_SPACING]) if (tunnelAt(s, 25)) return 'none';
  const type = PATTERN[(id + course.seed) % PATTERN.length]!;
  return course.mix.includes(type) ? type : course.mix[(id + course.seed) % course.mix.length]!;
}
const featureAt = (s: number) => Math.floor((s - FIRST_FEATURE) / FEATURE_SPACING);

export function featuresNear(s: number): number[] {
  const i = featureAt(s);
  return [i - 1, i, i + 1].filter((k) => k >= 0);
}

const ramps = new Map<number, Ramp>();

export function getRamp(id: number): Ramp | null {
  const type = featureType(id);
  if (type !== 'ramp' && type !== 'bigRamp') return null;
  let r = ramps.get(id);
  if (!r) {
    const big = type === 'bigRamp';
    const lip = featureStart(id) + (id === 0 ? 0 : hash(id * 3.1) * 22);
    r = {
      id,
      lip,
      big,
      x: trackCenter(lip) + (id === 0 ? 0 : (hash(id * 7.7) - 0.5) * 14),
      len: big ? 25 : 15 + hash(id * 5.3) * 4,
      height: big ? 5.4 : 2.2 + hash(id * 9.9) * 1.2,
    };
    ramps.set(id, r);
  }
  return r;
}

export function rampsNear(s: number): Ramp[] {
  const i = featureAt(s);
  const out: Ramp[] = [];
  for (let k = Math.max(0, i - 1); k <= i + 1; k++) {
    const r = getRamp(k);
    if (r) out.push(r);
  }
  return out;
}

export function nextRamp(s: number): Ramp | null {
  for (let k = Math.max(0, featureAt(s)); k < featureAt(s) + 4; k++) {
    const r = getRamp(k);
    if (r && r.lip > s) return r;
  }
  return null;
}

const crevasses = new Map<number, Crevasse>();

export function getCrevasse(id: number): Crevasse | null {
  if (id < 0 || featureType(id) !== 'crevasse') return null;
  let c = crevasses.get(id);
  if (!c) {
    const start = Math.round((featureStart(id) + 55) / CREVASSE_WALL) * CREVASSE_WALL;
    c = {
      id,
      start,
      end: start + CREVASSE_LEN,
      bridgeX: trackCenter(start) + (hash(id * 4.4) - 0.5) * 16,
      broken: id > PATTERN.length && hash(id * 2.2) < 0.6,
    };
    crevasses.set(id, c);
  }
  return c;
}

/** The crevasse at or just ahead of `s`, if any. */
export function crevasseNear(s: number, ahead = 0): Crevasse | null {
  for (const id of [featureAt(s), featureAt(s + ahead)]) {
    const c = getCrevasse(id);
    if (c && s <= c.end && s + ahead >= c.start) return c;
  }
  return null;
}

export function gatesOf(id: number): Gate[] {
  if (id < 0 || featureType(id) !== 'gates') return [];
  const flip = hash(id * 6.1) < 0.5 ? 1 : -1;
  return [0, 1, 2, 3].map((i) => {
    const s = featureStart(id) + 12 + i * 25;
    return { id: `g${id}:${i}`, s, x: trackCenter(s) + flip * (i % 2 ? -1 : 1) * 6.5 };
  });
}

export function logRows(id: number): [number, number] {
  return [featureStart(id) + 38, featureStart(id) + 84];
}

export function rimHeight(x: number, z: number): number {
  const s = -z;
  const ease = smooth(0, 80, s);
  const off = x - trackCenter(s);
  // A frozen lake lies flat: no rollers, no banking, and the cliffs stand back from its shores.
  const calm = 1 - lakeAt(s);
  let y = -0.34 * s - fallen(s) + lakeLift(s) + (1.4 * Math.sin(s / 19) + 6 * Math.sin(s / 70)) * ease * calm;
  y += banking(s) * Math.max(-26, Math.min(26, off)) * ease * calm;
  const e = Math.max(0, Math.abs(off) - halfAt(s));
  y += e < 14 ? e * e * 0.035 : 6.86 + (e - 14) * 0.98;
  if (e > 6) {
    const cliff = cliffAt(s, off > 0 ? 1 : -1) * calm;
    if (cliff > 0) y += cliff * (17 * smooth(6, 13, e) + 3 * smooth(8, 18, e) * Math.sin(s / 7) * Math.sin(x / 5));
  }
  return y;
}

export function baseHeight(x: number, z: number): number {
  const s = -z;
  const c = crevasseNear(s);
  const cut = c ? clamp01((s - c.start) / CREVASSE_WALL) * clamp01((c.end - s) / CREVASSE_WALL) : 0;
  return rimHeight(x, z) - cut * CREVASSE_DEPTH;
}

/** 0..1: how much of a rock wall lines this side of the run. The sides alternate. */
export function cliffAt(s: number, side: number): number {
  return Math.max(canyonAt(s), smooth(0.25, 0.6, Math.sin(s / 105 + course.seed + (side > 0 ? 0.4 : 3.4))));
}

export function rampHeight(x: number, z: number): number {
  const s = -z;
  const peak = peakNear(s);
  if (peak) return peakShape(x, s) * (risen.get(peak.s) ?? 0);
  const ridge = ridgeShape(x, s);
  if (ridge > 0) return ridge;
  for (const r of rampsNear(s)) {
    const u = (s - (r.lip - r.len)) / r.len;
    if (u < 0 || u > 1) continue;
    const side = 1 - smooth(4.5, 6, Math.abs(x - r.x));
    if (side > 0) return r.height * u * u * side;
  }
  return 0;
}

export function surfaceHeight(x: number, z: number): number {
  return rimHeight(x, z) + rampHeight(x, z);
}

export function onBridge(x: number, s: number, c: Crevasse): boolean {
  if (Math.abs(x - c.bridgeX) > BRIDGE_HALF) return false;
  const u = (s - c.start) / CREVASSE_LEN;
  return !c.broken || u < 0.3 || u > 0.7;
}

export function height(x: number, z: number): number {
  const s = -z;
  const c = crevasseNear(s);
  if (c && onBridge(x, s, c)) return rimHeight(x, z);
  return baseHeight(x, z) + rampHeight(x, z);
}

const ROUTE = 9; // metres from the middle to the bridge
export const DECK_HALF = 3.7;
const DECK_LIP = 7; // how high the end of the bridge stands over the snow

/** Middle of the bridge at `s`, or null away from one. */
export function deckLine(s: number): { x: number; y: number; section: Section } | null {
  const r = sectionAt('routes', s);
  if (!r) return null;
  const x = (at: number) => trackCenter(at) + r.side! * ROUTE;
  const from = r.s + 1;
  const to = r.s + r.len;
  const u = (s - from) / (to - from);
  if (u < 0) return null;
  const y0 = rimHeight(x(from), -from);
  const y1 = rimHeight(x(to), -to) + DECK_LIP;
  return { x: x(s), y: y0 + (y1 - y0) * u + 2.2 * Math.pow(clamp01((u - 0.92) / 0.08), 2), section: r };
}

/** Height of the bridge over a point, or null if there is none. */
export function deckAt(x: number, s: number): number | null {
  const d = deckLine(s);
  return d && Math.abs(x - d.x) < DECK_HALF ? d.y : null;
}

/** What somebody at height `y` would stand on: the bridge if they are above it, or the snow underneath it. */
export function groundUnder(x: number, z: number, y: number, f: (x: number, z: number) => number = surfaceHeight): number {
  const deck = deckAt(x, -z);
  const snow = f(x, z);
  return deck !== null && y > deck - 1.3 ? Math.max(deck, snow) : snow;
}

export interface Cable {
  from: number;
  to: number;
  side: number;
}

export const cableOf = (r: Section): Cable => ({ from: r.s + 4, to: r.s + r.len + 45, side: -r.side! });

/** The cable car line at `s`, with some rope to spare either end. */
export function cableNear(s: number): Cable | null {
  const r = sectionAt('routes', s, 0, 45);
  if (!r) return null;
  const c = cableOf(r);
  return s >= c.from && s <= c.to ? c : null;
}

/** The roof of a cabin `s` metres down the hill. */
export function roofAt(c: Cable, s: number): { x: number; y: number } {
  const x = (at: number) => trackCenter(at) + c.side * 10.5;
  const u = (s - c.from) / (c.to - c.from);
  const y0 = rimHeight(x(c.from), -c.from) + 2;
  const y1 = rimHeight(x(c.to), -c.to) + 9;
  const snow = rimHeight(x(s), -s) + 2;
  return { x: x(s), y: Math.max(snow, y0 + (y1 - y0) * u - 3 * Math.sin(u * Math.PI)) };
}

export interface Ring {
  id: string;
  s: number;
  x: number;
  y: number;
}
export const RING = 7; // radius

/** Hoops hung in the sky along the best way down from a leap. */
export function ringsOf(x: Section): Ring[] {
  if (course.flying) {
    // A winding line of them all the way down: side to side, and up and over.
    const out: Ring[] = [];
    for (let i = 0, s = x.s + 130; s < course.length - 190; i++, s += 82) {
      const p = trackCenter(s) + 13 * Math.sin(i * 1.25 + course.seed) * Math.min(1, i / 3);
      out.push({ id: `sky${i}`, s, x: p, y: rimHeight(trackCenter(s), -s) + 33 + 15 * Math.sin(i * 0.83 + course.seed * 2) });
    }
    return out;
  }
  const reach = x.len * 0.66;
  const deep = x.deep ?? 60;
  // Measured from real flights: it goes down faster the taller the cliff.
  const fall = 0.4 + Math.max(0, deep - 95) * 0.035;
  return [0.17, 0.33, 0.49, 0.65, 0.81].map((u, i) => {
    const s = x.s + reach * u;
    const px = trackCenter(s) + (i % 2 ? 4 : -4) * Math.min(1, i);
    return { id: `r${x.s}:${i}`, s, x: px, y: rimHeight(trackCenter(s), -s) + deep * (1 - Math.pow(u, 1.25) * fall) };
  });
}

/** Where the gold line runs: a lazy weave down the valley that lines you up for every ramp and gate. */
export function lineX(s: number): number {
  let x = trackCenter(s) + Math.sin(s / 38) * 5;
  const pull = (to: number, at: number, before: number, after: number) => {
    const w = s < at ? smooth(at - before, at - before * 0.35, s) : 1 - smooth(at + after * 0.4, at + after, s);
    x += (to - x) * w;
  };
  for (const id of [featureAt(s) - 1, featureAt(s), featureAt(s) + 1]) {
    if (id < 0) continue;
    const r = getRamp(id);
    if (r) pull(r.x, r.lip, 60, 60);
    const c = getCrevasse(id);
    if (c && !c.broken) pull(c.bridgeX, (c.start + c.end) / 2, 60, 40);
    for (const g of gatesOf(id)) pull(g.x, g.s, 13, 13);
  }
  const peak = peakNear(s, 60, 70);
  if (peak) pull(peak.x, peak.s, 100, 80);
  const split = sectionAt('split', s, 70, 45);
  if (split) {
    const w = smooth(split.s - 70, split.s - 10, s) * (1 - smooth(split.s + split.len, split.s + split.len + 45, s));
    x += (trackCenter(s) + split.side! * LANE - x) * w;
  }
  // Out over the bridge.
  const ways = sectionAt('routes', s, 70, 45);
  if (ways) {
    const w = smooth(ways.s - 70, ways.s - 8, s) * (1 - smooth(ways.s + ways.len + 5, ways.s + ways.len + 45, s));
    x += (trackCenter(s) + ways.side! * ROUTE - x) * w;
  }
  // Keep clear of closing walls.
  const narrow = canyonAt(s);
  if (narrow > 0) x = trackCenter(s) + (x - trackCenter(s)) * (1 - narrow * 0.35);
  return x;
}

export interface Gold {
  id: number;
  s: number;
  x: number;
  y: number;
}

const GOLD_STEP = 7;
const golds = new Map<number, Gold | null>();

/** One pickup slot every few metres. Some are empty, so the line comes in readable runs. */
export function goldAt(id: number): Gold | null {
  const known = golds.get(id);
  if (known !== undefined) return known;
  const s = id * GOLD_STEP;
  let gold: Gold | null = null;
  const run = Math.floor(id / 9);
  const nearLog = featuresNear(s).some((f) => featureType(f) === 'logs' && logRows(f).some((row) => Math.abs(s - row) < 9));
  const c = crevasseNear(s);
  if (s > 24 && s < course.length && (id % 9 < 7 || hash(run) < 0.35) && !(c && c.broken)) {
    const x = lineX(s);
    let y = rimHeight(x, -s) + rampHeight(x, -s) + 0.95;
    // Past a ramp the line takes to the air, along the path of a good jump.
    for (const r of rampsNear(s)) {
      const d = s - r.lip;
      if (d < 0 || d > 75) continue;
      y = Math.max(y, rimHeight(x, -s) + 0.95 + r.height + ((2 * r.height) / r.len) * d - (d * d) / 138);
    }
    // The line runs up over a peak before the peak exists, as a warning.
    y = Math.max(y, rimHeight(x, -s) + peakShape(x, s) + 0.95);
    const peak = peakNear(s, 0, 60);
    if (peak && s > peak.s) {
      const d = s - peak.s;
      y = Math.max(y, rimHeight(x, -s) + 0.95 + PEAK_HEIGHT + ((2 * PEAK_HEIGHT) / PEAK_RUN) * d - (d * d) / 138);
    }
    const deck = deckAt(x, s);
    if (deck !== null) y = Math.max(y, deck + 0.95);
    if (nearLog) y += 1.7;
    gold = { id, s, x, y };
  }
  golds.set(id, gold);
  return gold;
}

export const goldIndex = (s: number) => Math.floor(s / GOLD_STEP);

const chunks = new Map<number, Obstacle[]>();

export function obstaclesIn(chunk: number): Obstacle[] {
  if (chunk < 0) return [];
  const cached = chunks.get(chunk);
  if (cached) return cached;

  const list: Obstacle[] = [];
  const add = (n: number, x: number, s: number, type: Obstacle['type'], half = 0) => {
    const scale = type === 'log' ? 1 : type === 'tree' ? 0.9 + hash(n + 0.3) * 0.9 : 0.8 + hash(n + 0.3) * 0.7;
    list.push({
      id: `${chunk}:${list.length}`,
      type,
      x,
      y: rimHeight(x, -s),
      z: -s,
      r: type === 'log' ? half : type === 'tree' ? 0.45 * scale : 1.0 * scale,
      h: type === 'log' ? 1 : type === 'tree' ? 5.5 * scale : 0.9 * scale,
      scale,
      rot: type === 'log' ? Math.atan((rimHeight(x + 3, -s) - rimHeight(x - 3, -s)) / 6) : hash(n + 0.9) * Math.PI * 2,
    });
  };
  const inChunk = (s: number) => Math.floor(s / CHUNK_LEN) === chunk;
  const nearCrevasse = (s: number, before: number, after: number) =>
    featuresNear(s).some((id) => {
      const c = getCrevasse(id);
      return c !== null && s > c.start - before && s < c.end + after;
    });

  // Forest on the banks.
  for (let i = 0; i < 30; i++) {
    const n = chunk * 101 + i * 3.7;
    const s = (chunk + hash(n)) * CHUNK_LEN;
    const side = hash(n + 1.1) < 0.5 ? -1 : 1;
    const out = TRACK_HALF + 2 + hash(n + 2.2) * 34;
    // Nothing grows out of the rock face, or over thin air.
    if (out > TRACK_HALF + 4 && out < TRACK_HALF + 16 && cliffAt(s, side) > 0.1) continue;
    if (nearCrevasse(s, 3, 3) || tunnelAt(s, 8)) continue;
    if (canyonAt(s) > 0.05 && out < TRACK_HALF + 16) continue;
    if (out < TRACK_HALF + 5 && peakNear(s)) continue;
    // Nothing grows on a frozen lake.
    if (out < halfAt(s) + 3 && sectionAt('lake', s, 8, 8)) continue;
    add(n, trackCenter(s) + side * out, s, 'tree');
  }

  // Fallen trunks to jump. The first row spans the whole run; the second leaves a gap.
  for (const id of featuresNear((chunk + 0.5) * CHUNK_LEN)) {
    if (featureType(id) !== 'logs') continue;
    const [first, second] = logRows(id);
    if (inChunk(first)) {
      add(id * 31, trackCenter(first) - 8.4, first, 'log', 8.2);
      add(id * 31 + 5, trackCenter(first) + 8.4, first + 0.8, 'log', 8.2);
    }
    if (inChunk(second)) {
      const side = hash(id * 8.8) < 0.5 ? -1 : 1;
      add(id * 37, trackCenter(second) + side * 5, second, 'log', 10.5);
    }
  }

  // Hazards on the run. Ramp approaches, landing lines and crevasse lips stay clear.
  const count = isRace()
    ? chunk < 3 || (chunk + 1) * CHUNK_LEN > course.length ? 0 : Math.round(course.hazard * (0.6 + hash(chunk * 3.3) * 1.6))
    : chunk < 8 ? 0 : Math.min(5, 1 + Math.floor((chunk - 8) / 14));
  for (let i = 0; i < count; i++) {
    const n = chunk * 977 + i * 13.3;
    const s = (chunk + hash(n)) * CHUNK_LEN;
    const x = trackCenter(s) + (hash(n + 1.7) - 0.5) * 2 * (TRACK_HALF - 2);
    const onLine = [...rampsNear(s), ...rampsNear(s - 115)].some(
      (r) => s > r.lip - 60 && s < r.lip + 120 && Math.abs(x - r.x) < 6,
    );
    const nearGate = featuresNear(s).some((id) => gatesOf(id).some((g) => Math.abs(g.s - s) < 22 && Math.abs(g.x - x) < 7));
    const nearLog = featuresNear(s).some(
      (id) => featureType(id) === 'logs' && logRows(id).some((row) => s > row - 24 && s < row + 50),
    );
    // The gold line is a promise: nothing solid ever stands on it.
    if (Math.abs(x - lineX(s)) < 4.6) continue;
    if (onLine || nearGate || nearLog || nearCrevasse(s, 45, 45)) continue;
    if (tunnelAt(s, 40) && !tunnelAt(s, -30)) continue;
    const ways = sectionAt('routes', s, 12, 110);
    if (ways && (s > ways.s + ways.len || s < ways.s + PLUNGE + 20 || Math.abs(x - trackCenter(s)) > 5)) continue;
    if (sectionAt('leap', s, 40, 20)) continue;
    if (peakNear(s, 50, 90) || sectionAt('ice', s, 10, 10) || sectionAt('lake', s, 15, 15) || sectionAt('bends', s, 20, 20) || sectionAt('drop', s, 10, 130)) continue;
    if (sectionAt('split', s, 12, 12) && Math.abs(x - trackCenter(s)) < 8) continue;
    if (Math.abs(x - trackCenter(s)) > halfAt(s) - 1) continue;
    add(n, x, s, hash(n + 2.9) < 0.6 && !tunnelAt(s) ? 'tree' : 'rock');
  }

  chunks.set(chunk, list);
  return list;
}

export interface Spire {
  x: number;
  y: number;
  z: number;
  width: number;
  tall: number;
  rot: number;
}

/** Giant rock towers behind the banks. Scenery only, out of reach of the run. */
export function spiresIn(chunk: number): Spire[] {
  const out: Spire[] = [];
  for (const side of [-1, 1]) {
    const n = chunk * 53.7 + side * 11;
    const s = (chunk + hash(n + 1)) * CHUNK_LEN;
    if (hash(n) > 0.42 || tunnelAt(s, 60)) continue;
    const x = trackCenter(s) + side * (56 + hash(n + 2) * 12);
    out.push({ x, y: rimHeight(x, -s) - 14, z: -s, width: 8 + hash(n + 3) * 8, tall: 46 + hash(n + 4) * 46, rot: hash(n + 5) * 6 });
  }
  return out;
}
