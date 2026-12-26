import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { GhostRun } from './ghost';
import HEX from './hex.json';
import type { Track } from './tracks';

/**
 * Time medals on a race. Bronze, silver and gold are the three rivals' pace times.
 * Hex sits above gold and stays secret until you have gold: it is the dev's own record run.
 */
export type Tier = 0 | 1 | 2 | 3 | 4;
export const TIER_NAMES = ['No medal', 'Bronze', 'Silver', 'Gold', 'Hex'] as const;

interface HexFile {
  by: string;
  /** False until the real runs are in. Until then the Hex times below are stand-ins. */
  recorded: boolean;
  /** Track id to seconds. */
  times: Record<string, number>;
  /** Today's track changes every day, so it gets the recorded run's share of gold instead. */
  daily: number | null;
  /** Track ids that have a ghost of the record run in public/hex/. */
  ghosts: string[];
}

const hex = HEX as HexFile;
/** Who set the Hex times. */
export const HEX_BY = hex.by;
export const HEX_RECORDED = hex.recorded;
/** Stand-in until the real runs are recorded: ten percent under gold. */
const STAND_IN = 0.9;

export interface MedalTimes {
  bronze: number;
  silver: number;
  gold: number;
  hex: number;
}

/** Races judged on the clock. Gliding, the eagle chase and the endless run have medals of their own or none. */
export const timed = (track: Track | null): track is Track => !!track && !track.flying && !track.hunt;

/** The skis got about 7% quicker after these times were set, so every target tightens by the same share. */
export const PACE_SCALE = 1;
const quicker = (t: number) => Math.round(t * PACE_SCALE * 10) / 10;

export function medalTimes(track: Track | null): MedalTimes | null {
  if (!timed(track)) return null;
  const [gold, silver, bronze] = track.pace.map(quicker) as [number, number, number];
  const set = hex.times[track.id];
  const share = track.id.startsWith('daily-') && hex.daily ? hex.daily : STAND_IN;
  return { bronze, silver, gold, hex: set !== undefined ? Math.round(set * PACE_SCALE * 100) / 100 : Math.round(gold * share * 100) / 100 };
}

export function tierFor(times: MedalTimes | null, time: number | undefined): Tier {
  if (!times || time === undefined || !Number.isFinite(time)) return 0;
  return time <= times.hex ? 4 : time <= times.gold ? 3 : time <= times.silver ? 2 : time <= times.bronze ? 1 : 0;
}

/** Best medal on a track from a best time. */
export const medalOf = (track: Track | null, time: number | undefined): Tier => tierFor(medalTimes(track), time);

/** The quickest a saved time can honestly be. Anything faster is thrown out as a bug. */
export function fastestFair(track: Track): number {
  const times = medalTimes(track);
  // Shortcuts and adrenaline can take a run well past the gold pace, so the floor sits low.
  return Math.min(track.pace[0] * PACE_SCALE * 0.62, (times?.hex ?? Infinity) * 0.75);
}

const ghostCache = new Map<string, Promise<GhostRun | null>>();

/** The record run's ghost on this track, when one was recorded. */
export function hexGhost(id: string): Promise<GhostRun | null> {
  if (!hex.ghosts.includes(id)) return Promise.resolve(null);
  let found = ghostCache.get(id);
  if (!found) {
    found = fetch(`./hex/${id}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<GhostRun>) : null))
      .then((run) => (run && run.id === id && Array.isArray(run.data) ? run : null))
      .catch(() => null);
    ghostCache.set(id, found);
  }
  return found;
}

export const hasHexGhost = (id: string): boolean => hex.ghosts.includes(id);

/* ---------- Recording the Hex runs (dev only) ---------- */

/** One record run: its time and its ghost. */
export interface HexRecord {
  time: number;
  /** On a daily track: the time as a share of gold, so it carries over to every day. */
  share?: number;
  run: GhostRun;
}

const REC_FLAG = 'talonfall-hexrec';
const REC_KEY = 'talonfall-hexrec-runs';

// RUN blocks browser storage, so this keeps to its device cache, read once and held in memory.
const cache = RundotGameAPI.deviceCache;
const put = (key: string, value: string) => cache.setItem(key, value).catch(() => undefined);

let recording = false;
let memory: Record<string, HexRecord> = {};
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  listeners.forEach((fn) => fn());
};
/** Goes up whenever recording is switched or a record is kept, so the screens can redraw. */
export const recordingVersion = (): number => version;

/** Turn recording on with ?hexrec in the address, off with ?hexrec=off. It remembers between visits. */
async function startRecording() {
  let ask: string | null = null;
  try {
    ask = new URLSearchParams(location.search).get('hexrec');
  } catch {
    /* no address inside some players */
  }
  try {
    if (ask !== null) {
      recording = ask !== 'off' && ask !== '0';
      void put(REC_FLAG, recording ? '1' : '0');
    } else recording = (await cache.getItem(REC_FLAG)) === '1';
    const raw = await cache.getItem(REC_KEY);
    if (raw) memory = { ...(JSON.parse(raw) as Record<string, HexRecord>), ...memory };
  } catch {
    /* start with nothing saved */
  }
  changed();
}
void startRecording();

export const isRecording = (): boolean => recording;
export function setRecording(on: boolean): void {
  recording = on;
  void put(REC_FLAG, on ? '1' : '0');
  changed();
}
export function onRecording(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// Typing "hexrec" anywhere flips it, for places where the address cannot be changed.
if (typeof window !== 'undefined') {
  let typed = '';
  window.addEventListener('keydown', (e) => {
    if (e.key.length !== 1 || e.target instanceof HTMLInputElement) return;
    typed = (typed + e.key.toLowerCase()).slice(-6);
    if (typed === 'hexrec') {
      typed = '';
      setRecording(!recording);
    }
  });
}

export const hexRecords = (): Record<string, HexRecord> => memory;

/** Keep this run if it is the fastest recorded here. Daily tracks share one slot. True when it was kept. */
export function recordHex(track: Track, time: number, run: GhostRun): boolean {
  if (!recording || !timed(track)) return false;
  const daily = track.id.startsWith('daily-');
  const slot = daily ? 'daily' : track.id;
  const share = daily ? Math.round((time / track.pace[0]) * 10000) / 10000 : undefined;
  const was = memory[slot];
  if (was && (daily ? (was.share ?? Infinity) <= share! : was.time <= time)) return false;
  memory = { ...memory, [slot]: { time, share, run } };
  void put(REC_KEY, JSON.stringify(memory));
  changed();
  return true;
}

export function clearHexRecords(): void {
  memory = {};
  void cache.removeItem(REC_KEY).catch(() => undefined);
  changed();
}

/** Everything recorded, in the shape that goes into the game: times, the daily share and every ghost. */
export function hexExport(by = HEX_BY): string {
  const all = hexRecords();
  const times: Record<string, number> = {};
  const runs: Record<string, GhostRun> = {};
  let daily: number | null = null;
  for (const [slot, r] of Object.entries(all)) {
    if (slot === 'daily') daily = r.share ?? null;
    else {
      times[slot] = Math.round(r.time * 100) / 100;
      runs[slot] = r.run;
    }
  }
  return JSON.stringify({ by, recorded: true, times, daily, ghosts: Object.keys(runs), runs }, null, 1);
}
