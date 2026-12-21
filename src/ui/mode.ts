import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Mode } from '../GameEvents';
import type { Ride } from '../models';
import type { Sound } from './Settings';
import { DEFAULT_CONTROLS, cleanControls, type Controls } from '../keys';

const KEY = 'whiteout-mode';
const RIDE_KEY = 'whiteout-ride';
const OUTFIT_KEY = 'whiteout-outfit';
const SOUND_KEY = 'whiteout-sound';

export function defaultMode(): Mode {
  return matchMedia('(pointer: coarse)').matches ? 'phone' : 'laptop';
}

/** The player's last choice on this device, if they made one. RUN blocks browser storage, so use its cache. */
export async function savedMode(): Promise<Mode | null> {
  try {
    const saved = await RundotGameAPI.deviceCache.getItem(KEY);
    return saved === 'phone' || saved === 'laptop' ? saved : null;
  } catch {
    return null;
  }
}

export function saveMode(mode: Mode): void {
  RundotGameAPI.deviceCache.setItem(KEY, mode).catch(() => undefined);
}

export async function savedRide(): Promise<Ride> {
  try {
    const saved = await RundotGameAPI.deviceCache.getItem(RIDE_KEY);
    return saved === 'sledge' || saved === 'sleigh' ? saved : 'skis';
  } catch {
    return 'skis';
  }
}

export function saveRide(ride: Ride): void {
  RundotGameAPI.deviceCache.setItem(RIDE_KEY, ride).catch(() => undefined);
}

export async function savedOutfit(): Promise<number> {
  try {
    return Number(await RundotGameAPI.deviceCache.getItem(OUTFIT_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function saveOutfit(index: number): void {
  RundotGameAPI.deviceCache.setItem(OUTFIT_KEY, String(index)).catch(() => undefined);
}

export const DEFAULT_SOUND: Sound = { music: 0.8, effects: 0.9 };

export async function savedSound(): Promise<Sound> {
  try {
    const raw = JSON.parse((await RundotGameAPI.deviceCache.getItem(SOUND_KEY)) ?? 'null') as Sound | null;
    return raw && Number.isFinite(raw.music) && Number.isFinite(raw.effects) ? raw : DEFAULT_SOUND;
  } catch {
    return DEFAULT_SOUND;
  }
}

const WARDROBE_KEY = 'wardrobe';

export interface Wardrobe {
  jacket: number;
  hat: number;
}

export async function savedWardrobe(): Promise<Wardrobe> {
  try {
    const w = JSON.parse((await RundotGameAPI.deviceCache.getItem(WARDROBE_KEY)) ?? 'null') as Wardrobe | null;
    return w && Number.isInteger(w.jacket) && Number.isInteger(w.hat) ? w : { jacket: 0, hat: 0 };
  } catch {
    return { jacket: 0, hat: 0 };
  }
}

export function saveWardrobe(w: Wardrobe): void {
  RundotGameAPI.deviceCache.setItem(WARDROBE_KEY, JSON.stringify(w)).catch(() => undefined);
}

const GRAPHICS_KEY = 'graphics';

export async function savedGraphics(): Promise<number> {
  try {
    const level = Number(await RundotGameAPI.deviceCache.getItem(GRAPHICS_KEY));
    return level >= 0 && level <= 4 ? Math.round(level) : 0;
  } catch {
    return 0;
  }
}

export function saveGraphics(level: number): void {
  RundotGameAPI.deviceCache.setItem(GRAPHICS_KEY, String(level)).catch(() => undefined);
}

const CLEAN_KEY = 'clean-screen';

/** Whether the player asked for nothing on screen but the mountain. */
export async function savedClean(): Promise<boolean> {
  try {
    return (await RundotGameAPI.deviceCache.getItem(CLEAN_KEY)) === '1';
  } catch {
    return false;
  }
}

export function saveClean(on: boolean): void {
  RundotGameAPI.deviceCache.setItem(CLEAN_KEY, on ? '1' : '0').catch(() => undefined);
}

const CONTROLS_KEY = 'controls';

export async function savedControls(): Promise<Controls> {
  try {
    return cleanControls(JSON.parse((await RundotGameAPI.deviceCache.getItem(CONTROLS_KEY)) ?? 'null'));
  } catch {
    return DEFAULT_CONTROLS;
  }
}

export function saveControls(c: Controls): void {
  RundotGameAPI.deviceCache.setItem(CONTROLS_KEY, JSON.stringify(c)).catch(() => undefined);
}

export function saveSound(sound: Sound): void {
  RundotGameAPI.deviceCache.setItem(SOUND_KEY, JSON.stringify(sound)).catch(() => undefined);
}
