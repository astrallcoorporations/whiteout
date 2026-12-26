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

export type ShareOutcome = 'shared' | 'copied' | 'failed' | 'cancelled';

export interface ShareResult {
  outcome: ShareOutcome;
  /** When nothing could copy it: the link itself, for the player to copy by hand. */
  link?: string;
}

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

/**
 * Off RUN the whole run rides in the address, and chat apps cut long addresses short (Discord stops at 2,000
 * characters). So those links carry one sample in every LINK_EVERY, and the game fills the gaps back in.
 */
const LINK_EVERY = 5;

/** Every `every`th sample, plus the last one so the ghost still crosses the line. */
function thin(data: number[], every: number): number[] {
  const n = data.length / FIELDS;
  const out: number[] = [];
  for (let i = 0; i < n; i += every) out.push(...data.slice(i * FIELDS, i * FIELDS + FIELDS));
  if ((n - 1) % every) out.push(...data.slice((n - 1) * FIELDS, n * FIELDS));
  return out;
}

/** Back to one sample every tenth of a second, drawing straight lines between the ones the link kept. */
function thicken(data: number[], every: number, total: number): number[] {
  const n = data.length / FIELDS;
  const out: number[] = [];
  for (let i = 0; i < total; i++) {
    const at = Math.min(i / every, n - 1);
    const a = Math.floor(at);
    const b = Math.min(a + 1, n - 1);
    const k = at - a;
    for (let f = 0; f < FIELDS; f++)
      out.push(
        Math.round(data[a * FIELDS + f]! + (data[b * FIELDS + f]! - data[a * FIELDS + f]!) * k),
      );
  }
  return out;
}

function paramsOf(c: Challenge, every = 1): Record<string, string> {
  const samples = c.run.data.length / FIELDS;
  return {
    challenge: VERSION,
    track: c.run.id,
    time: String(Math.round(c.run.time * 1000)),
    ride: c.run.ride,
    by: c.name,
    ghost: packGhost(every > 1 ? thin(c.run.data, every) : c.run.data),
    ...(every > 1 ? { every: String(every), samples: String(samples) } : {}),
  };
}

/** A challenge from a link's params, or null if they hold none or it does not add up. */
export function readChallenge(params: Record<string, string> | null | undefined): Challenge | null {
  if (!params || params['challenge'] !== VERSION) return null;
  const track = challengeTrack(params['track'] ?? '');
  const time = Number(params['time']) / 1000;
  const ride: Ride = params['ride'] === 'sledge' ? 'sledge' : 'skis';
  let data = unpackGhost(params['ghost'] ?? '');
  if (!track || !data || data.length < FIELDS * 2 || !Number.isFinite(time) || time < track.pace[0] * 0.62 || time > 600)
    return null;
  const every = Number(params['every'] ?? 1);
  if (every !== 1) {
    const samples = Number(params['samples']);
    if (!Number.isInteger(every) || every < 2 || every > 20) return null;
    if (!Number.isInteger(samples) || samples > MAX_SAMPLES || samples < data.length / FIELDS)
      return null;
    data = thicken(data, every, samples);
  }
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

/** Inside RUN, or a plain web page of our own (Vercel, local)? RUN's share links only exist inside RUN. */
function onRun(): boolean {
  try {
    return !RundotGameAPI.isMock();
  } catch {
    return false;
  }
}

/** The old way to copy, for pages (and frames) where the clipboard API says no. */
function copyByHand(text: string): boolean {
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.appendChild(box);
  box.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  box.remove();
  return ok;
}

/** Phones get their share sheet, computers get the link on the clipboard, and anything else shows the link. */
async function sendLink(link: string, title: string, text: string): Promise<ShareResult> {
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (phone && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url: link });
      return { outcome: 'shared' };
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') return { outcome: 'cancelled' };
      /* no share sheet after all: copy instead */
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    return { outcome: 'copied' };
  } catch {
    /* blocked: try the old way */
  }
  return copyByHand(link) ? { outcome: 'copied' } : { outcome: 'failed', link };
}

/** Send somebody a map from the community. */
export async function shareMap(id: string, name: string): Promise<ShareResult> {
  const title = `Ride ${name} in Talonfall`;
  const text = 'Drop in and beat the time of whoever made it.';
  if (onRun()) {
    try {
      await RundotGameAPI.social.shareLinkAsync({ shareParams: { map: id }, metadata: { title, description: text }, slug: 'ride-my-map' });
      return { outcome: 'shared' };
    } catch (err) {
      console.warn('RUN could not make a share link', err);
      return { outcome: 'failed' };
    }
  }
  return sendLink(`${location.origin}${location.pathname}${location.search}#${new URLSearchParams({ map: id }).toString()}`, title, text);
}

/** The map in this page's own address, taken out of it once read. */
export function mapInAddress(): string | null {
  const id = new URLSearchParams(location.hash.slice(1)).get('map');
  if (id) history.replaceState(null, '', location.pathname + location.search);
  return id;
}

/** Send a run to friends: RUN's share link inside RUN, else a link to this page that carries the run. */
export async function shareChallenge(c: Challenge, trackName: string): Promise<ShareResult> {
  const title = `Beat my ${clock(c.run.time)} on ${trackName}`;
  const text = 'My ghost is waiting at the top. Race it down the mountain.';
  if (onRun()) {
    try {
      await RundotGameAPI.social.shareLinkAsync({
        // RUN wants these under about 100 KB. A very long run goes thinned out, like the links outside RUN.
        shareParams: paramsOf(c, c.run.data.length / FIELDS > 1500 ? LINK_EVERY : 1),
        metadata: { title, description: text },
        slug: 'beat-my-time',
      });
      RundotGameAPI.analytics.recordCustomEvent('challenge_shared', {
        course: c.run.id,
        time: Math.round(c.run.time),
      });
      return { outcome: 'shared' };
    } catch (err) {
      // This page's own address is RUN's file server, which opens nothing for a friend, so do not hand that out.
      console.warn('RUN could not make a share link', err);
      return { outcome: 'failed' };
    }
  }
  const link = `${location.origin}${location.pathname}${location.search}#${new URLSearchParams(paramsOf(c, LINK_EVERY)).toString()}`;
  return sendLink(link, title, `${text} ${title}.`);
}
