import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { GhostRun } from './ghost';
import { playerName } from './player';
import type { Ride } from './models';
import { TODAY, TRACKS, clock, dailyTrack, dayNumber, type Track } from './tracks';

/**
 * "Beat my time" links. A finished run travels inside the link itself, so a friend who opens it races your ghost
 * on the same mountain with no server in between. On RUN the run rides in the share link's params; anywhere else
 * it rides in the address after the #.
 */
export interface Challenge {
  /** Who set the time. */
  name: string;
  run: GhostRun;
}

export type ShareOutcome = 'shared' | 'copied' | 'failed';

const VERSION = '1';
const FIELDS = 4;
const MIN_SAMPLES = 10;
const MAX_SAMPLES = 2400;
/** Old daily tracks can still be raced from a link for a few weeks, then they are gone. */
const DAILY_DAYS = 30;

/** Any track a link may name: the eight races and the daily one, today's or a recent day's. Not gliding or the endless run. */
export function challengeTrack(id: string): Track | null {
  const race = TRACKS.find((t) => t.id === id);
  if (race) return race;
  if (id === TODAY.id) return TODAY;
  const day = /^daily-(\d+)$/.exec(id);
  if (!day) return null;
  const n = Number(day[1]);
  return Math.abs(n - dayNumber()) <= DAILY_DAYS ? dailyTrack(n) : null;
}

// --- Packing the ghost -------------------------------------------------------
// Each sample is four whole numbers that change a little from one tenth of a second to the next,
// so store the change, zigzag it to a positive number and write it in as few bytes as it needs.

function packGhost(data: number[]): string {
  const bytes: number[] = [];
  const prev = [0, 0, 0, 0];
  data.forEach((v, i) => {
    const f = i % FIELDS;
    const d = v - prev[f]!;
    prev[f] = v;
    let z = d >= 0 ? d * 2 : -d * 2 - 1;
    while (z >= 0x80) {
      bytes.push((z % 0x80) | 0x80);
      z = Math.floor(z / 0x80);
    }
    bytes.push(z);
  });
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x2000)
    text += String.fromCharCode(...bytes.slice(i, i + 0x2000));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unpackGhost(packed: string): number[] | null {
  let text: string;
  try {
    text = atob(packed.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  const data: number[] = [];
  const prev = [0, 0, 0, 0];
  let z = 0;
  let scale = 1;
  for (let i = 0; i < text.length; i++) {
    const b = text.charCodeAt(i);
    z += (b & 0x7f) * scale;
    if (b & 0x80) {
      scale *= 0x80;
      if (scale > 2 ** 35) return null;
      continue;
    }
    const f = data.length % FIELDS;
    const d = z % 2 ? -(z + 1) / 2 : z / 2;
    prev[f] = prev[f]! + d;
    data.push(prev[f]!);
    z = 0;
    scale = 1;
    if (data.length > MAX_SAMPLES * FIELDS) return null;
  }
  return scale === 1 && data.length % FIELDS === 0 ? data : null;
}

// --- Links -------------------------------------------------------------------

function paramsOf(c: Challenge): Record<string, string> {
  return {
    challenge: VERSION,
    track: c.run.id,
    time: String(Math.round(c.run.time * 1000)),
    ride: c.run.ride,
    by: c.name,
    ghost: packGhost(c.run.data),
  };
}

/** A challenge from a link's params, or null if they hold none or it does not add up. */
export function readChallenge(params: Record<string, string> | null | undefined): Challenge | null {
  if (!params || params['challenge'] !== VERSION) return null;
  const track = challengeTrack(params['track'] ?? '');
  const time = Number(params['time']) / 1000;
  const ride: Ride = params['ride'] === 'sledge' ? 'sledge' : 'skis';
  const data = unpackGhost(params['ghost'] ?? '');
  if (!track || !data || !Number.isFinite(time) || time < track.pace[0] * 0.75 || time > 600)
    return null;
  if (data.length < MIN_SAMPLES * FIELDS) return null;
  const name =
    (params['by'] ?? '')
      .replace(/[\u0000-\u001f]/g, '')
      .trim()
      .slice(0, 24) || 'A friend';
  return { name, run: { id: track.id, time, ride, data } };
}

/** A challenge left in the address after the #, for builds that run outside RUN. Taken out once read. */
export function challengeInAddress(): Challenge | null {
  try {
    if (!location.hash.includes('challenge=')) return null;
    const found = readChallenge(Object.fromEntries(new URLSearchParams(location.hash.slice(1))));
    history.replaceState(null, '', location.pathname + location.search);
    return found;
  } catch {
    return null;
  }
}

/** Your name as friends will see it on the link. */
export function myName(): string {
  const picked = playerName();
  if (picked) return picked;
  try {
    return RundotGameAPI.getProfile().username.slice(0, 24) || 'A friend';
  } catch {
    return 'A friend';
  }
}

/** Send a run to friends: RUN's share sheet when it is there, else a link on the clipboard. */
export async function shareChallenge(c: Challenge, trackName: string): Promise<ShareOutcome> {
  const shareParams = paramsOf(c);
  try {
    await RundotGameAPI.social.shareLinkAsync({
      shareParams,
      metadata: {
        title: `Beat my ${clock(c.run.time)} on ${trackName}`,
        description: 'My ghost is waiting at the top. Race it down the mountain.',
      },
      slug: 'beat-my-time',
    });
    RundotGameAPI.analytics.recordCustomEvent('challenge_shared', {
      course: c.run.id,
      time: Math.round(c.run.time),
    });
    return 'shared';
  } catch {
    /* not on RUN: fall back to a plain link */
  }
  try {
    const link = `${location.origin}${location.pathname}${location.search}#${new URLSearchParams(shareParams).toString()}`;
    await navigator.clipboard.writeText(link);
    return 'copied';
  } catch {
    return 'failed';
  }
}
