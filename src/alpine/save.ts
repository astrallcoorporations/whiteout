import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { FRESH_PROGRESS, type AlpineMode, type AlpineResult, type Progress } from './types';

const KEY = 'alpine-progress';

/** Null when the storage did not answer. That is not the same as nothing saved, and must never be written over. */
export async function loadProgress(): Promise<Progress | null> {
  let raw: string | null;
  try {
    raw = await RundotGameAPI.appStorage.getItem(KEY);
  } catch (err) {
    console.warn('Progress not loaded', err);
    return null;
  }
  try {
    if (raw) return level({ ...FRESH_PROGRESS, ...(JSON.parse(raw) as Partial<Progress>) });
  } catch (err) {
    console.warn('Saved progress is unreadable', err);
  }
  return { ...FRESH_PROGRESS, medals: {} };
}

/** True once it is safely stored. */
export async function saveProgress(p: Progress): Promise<boolean> {
  try {
    await RundotGameAPI.appStorage.setItem(KEY, JSON.stringify(p));
    return true;
  } catch (err) {
    console.warn('Progress not saved', err);
    return false;
  }
}

/** Runs finished before the saved record arrived, added on to it. */
export function combine(saved: Progress, played: Progress): Progress {
  const medals = { ...saved.medals };
  for (const [id, m] of Object.entries(played.medals)) if (m > (medals[id] ?? 0)) medals[id] = m;
  const buried = { ...saved.buried };
  for (const [id, n] of Object.entries(played.buried ?? {})) buried[id] = (buried[id] ?? 0) + n;
  return level({
    ...saved,
    xp: saved.xp + played.xp,
    distance: saved.distance + played.distance,
    descent: saved.descent + played.descent,
    runs: saved.runs + played.runs,
    topSpeed: Math.max(saved.topSpeed, played.topSpeed),
    biggestAir: Math.max(saved.biggestAir, played.biggestAir),
    bestTrick: played.bestTrick || saved.bestTrick,
    medals,
    endless: Math.max(saved.endless, played.endless),
    freestyle: Math.max(saved.freestyle, played.freestyle),
    ...(Object.keys(buried).length ? { buried } : {}),
    ...(saved.maps || played.maps ? { maps: quickest(saved.maps, played.maps) } : {}),
  });
}

const quickest = (a: Record<string, number> = {}, b: Record<string, number> = {}) => {
  const out = { ...a };
  for (const [id, t] of Object.entries(b)) out[id] = Math.min(t, out[id] ?? Infinity);
  return out;
};

const needs = (lv: number) => Math.round((500 * lv ** 1.22) / 50) * 50;

/** Work the level out from the total, so the two can never disagree. */
function level(p: Progress): Progress {
  let left = Math.max(0, p.xp);
  let lv = 1;
  while (lv < 200 && left >= needs(lv)) left -= needs(lv++);
  return { ...p, level: lv, into: left / needs(lv), next: needs(lv) - left };
}

type Run = Omit<AlpineResult, 'best' | 'newBest' | 'xp' | 'before' | 'after'>;

/** Work out what a run adds to the record. Storing it is up to the caller. */
export function bank(before: Progress, run: Run, mode: AlpineMode, map?: string): AlpineResult {
  const xp = Math.round((run.points * 0.06 + run.distance * 0.05 + run.medal * 150) / 5) * 5;
  const id = run.challenge ?? '';
  const best = mode === 'endless' ? before.endless : mode === 'freestyle' ? before.freestyle : 0;
  const now = mode === 'endless' ? run.distance : mode === 'freestyle' ? run.points : 0;
  // Times on maps go the other way: less is better.
  const had = before.maps?.[map ?? ''] ?? 0;
  const faster = !!map && !!run.clean && (!had || run.time < had);
  const after = level({
    ...before,
    xp: before.xp + xp,
    distance: before.distance + run.distance,
    descent: before.descent + run.descent,
    runs: before.runs + 1,
    topSpeed: Math.max(before.topSpeed, run.topSpeed),
    biggestAir: Math.max(before.biggestAir, run.biggestAir),
    bestTrick: run.bestTrick || before.bestTrick,
    medals: id && run.medal > (before.medals[id] ?? 0) ? { ...before.medals, [id]: run.medal } : before.medals,
    endless: mode === 'endless' ? Math.max(best, now) : before.endless,
    freestyle: mode === 'freestyle' ? Math.max(best, now) : before.freestyle,
    // Put back in last, so the maps not ridden for longest are the ones forgotten.
    ...(faster ? { maps: Object.fromEntries([...Object.entries(before.maps ?? {}).filter(([k]) => k !== map), [map, run.time] as const].slice(-150)) } : {}),
  });
  if (map) return { ...run, best: faster ? run.time : had, newBest: faster && had > 0, xp, before, after };
  return { ...run, best: Math.max(best, now), newBest: now > best && best > 0, xp, before, after };
}
