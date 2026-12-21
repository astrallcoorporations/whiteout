/**
 * Boost snow: streaks of glowing packed powder that throw you down the hill when you ski over them.
 * One look everywhere (cyan chevrons pointing downhill), so a player learns it once.
 *
 * Shared by every mode. Races place theirs from the course; other modes (the endless run) add a source with
 * `addPadSource` and get the same look, sound, effects and physics.
 */
import { CHUNK_LEN, course, isRace, lineX, sectionAt, secretAt, crevasseNear, peakNear, featuresNear, featureType, getRamp, gatesOf, logRows } from './terrain';

export interface BoostPad {
  /** Unique within a run, so each pad pays once per skier. */
  id: string;
  /** Top edge, in metres down the course. */
  s: number;
  x: number;
  /** 1 for an ordinary streak. Secret lanes lay stronger ones. */
  power?: number;
}

/** Length down the hill and half width of a streak. */
export const PAD_LEN = 8;
export const PAD_HALF = 1.7;
/** What a streak gives: an instant shove, then a short push and a raised top speed. */
export const PAD_KICK = 5;
export const PAD_BOOST = 1.1;
export const PAD_OVERDRIVE = 1.6;

type Source = (chunk: number) => BoostPad[];
const sources: Source[] = [];

/** Another mode's streaks. Called with a chunk index; return the pads whose top edge lies in it. */
export function addPadSource(source: Source): () => void {
  sources.push(source);
  return () => {
    const i = sources.indexOf(source);
    if (i >= 0) sources.splice(i, 1);
  };
}

const cache = new Map<string, BoostPad[]>();
let cachedFor: unknown = null;

/** Every streak whose top edge lies in a chunk. */
export function padsIn(chunk: number): BoostPad[] {
  if (cachedFor !== course) {
    cache.clear();
    cachedFor = course;
  }
  const key = `${chunk}`;
  const known = cache.get(key);
  if (known) return known;
  const list = chunk < 0 ? [] : [...racePads(chunk), ...sources.flatMap((f) => f(chunk))];
  cache.set(key, list);
  return list;
}

/** Streaks within reach of `s`: this chunk and its neighbours. */
export function padsNear(s: number): BoostPad[] {
  const c = Math.floor(s / CHUNK_LEN);
  return [...padsIn(c - 1), ...padsIn(c), ...padsIn(c + 1)];
}

/** Forget cached streaks, for a source whose layout just changed. */
export const clearPads = () => cache.clear();

/** True if `x`, `s` is on this streak. */
export const onPad = (p: BoostPad, x: number, s: number): boolean => s >= p.s && s <= p.s + PAD_LEN && Math.abs(x - p.x) < PAD_HALF;

/** Secret-lane streaks hit this much harder than the ones on the open run. */
export const LANE_POWER = 2.5;

const STEP = 230; // metres between streaks on the gold line
const FIRST = 260;

/**
 * In a race: one streak on the gold line every so often, where nothing else is going on, so the clean line pays.
 * And three down the floor of every secret lane, so the risk pays.
 */
function racePads(chunk: number): BoostPad[] {
  if (!isRace() || course.flying) return [];
  const out: BoostPad[] = [];
  const from = chunk * CHUNK_LEN;
  const to = from + CHUNK_LEN;
  for (let k = Math.ceil((from - FIRST) / STEP); FIRST + k * STEP < to; k++) {
    if (k < 0) continue;
    // Slide forward until the spot is quiet: no feature, section or peak right there.
    for (let tries = 0; tries < 6; tries++) {
      const s = FIRST + k * STEP + tries * 9;
      if (s < from || s >= to || s > course.length - 160) break;
      if (!quiet(s)) continue;
      out.push({ id: `line${k}`, s, x: lineX(s + PAD_LEN / 2) });
      break;
    }
  }
  for (const x of course.sections) {
    if (x.type !== 'secret') continue;
    for (const u of [0.36, 0.48, 0.7, 0.84]) {
      const s = Math.round(x.s + x.len * u);
      if (s < from || s >= to) continue;
      const lane = secretAt(s + PAD_LEN / 2);
      if (lane) out.push({ id: `lane${x.s}:${u}`, s, x: lane.x, power: LANE_POWER });
    }
  }
  return out;
}

function quiet(s: number): boolean {
  if (crevasseNear(s, PAD_LEN + 20) || crevasseNear(s - 20, 20)) return false;
  if (peakNear(s, 30, 30)) return false;
  for (const type of ['routes', 'split', 'ice', 'canyon', 'drop', 'leap', 'bends', 'ravine'] as const) if (sectionAt(type, s, 25, 25)) return false;
  for (const id of featuresNear(s)) {
    const r = getRamp(id);
    if (r && s > r.lip - r.len - 15 && s < r.lip + 45) return false;
    if (gatesOf(id).some((g) => Math.abs(g.s - s) < 18)) return false;
    if (featureType(id) === 'logs' && logRows(id).some((row) => s > row - 20 && s < row + 14)) return false;
  }
  return true;
}
