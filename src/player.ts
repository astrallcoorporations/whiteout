import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/** The name you race under: on the boards, on challenge links, and wherever else you show up. */
export const NAME_MIN = 2;
export const NAME_MAX = 16;

const KEY = 'player-name';

/** Letters, numbers, spaces and a few marks. Anything else goes, and runs of spaces become one. */
export function cleanName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _.'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX)
    .trim();
}

export const nameOk = (name: string): boolean => cleanName(name).length >= NAME_MIN;

const FIRST = ['Swift', 'Frost', 'Storm', 'Silver', 'Night', 'Polar', 'Wild', 'Ember', 'Iron', 'Ghost', 'Rapid', 'North'];
const SECOND = ['Lynx', 'Fox', 'Hawk', 'Wolf', 'Owl', 'Talon', 'Yeti', 'Bear', 'Raven', 'Stag', 'Hare', 'Falcon'];

/** A name to start from: your RUN name when you have one, else a random one. */
export function suggestName(random = false): string {
  if (!random) {
    try {
      const p = RundotGameAPI.getProfile();
      const name = cleanName(p.username ?? '');
      if (p.isAnonymous !== true && p.username !== 'unknown-user' && nameOk(name)) return name;
    } catch {
      /* not on RUN */
    }
  }
  const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
  return `${any(FIRST)}${any(SECOND)}${10 + Math.floor(Math.random() * 90)}`;
}

let current: string | null = null;

/** The chosen name, or null until one is picked. */
export const playerName = (): string | null => current;

export async function loadName(): Promise<string | null> {
  let raw: string | null = null;
  try {
    // Never hold the menu up for long: if storage does not answer, ask for a name.
    raw = await Promise.race([RundotGameAPI.appStorage.getItem(KEY), new Promise<null>((r) => setTimeout(() => r(null), 7000))]);
  } catch {
    /* not saved anywhere yet */
  }
  const name = raw ? cleanName(raw) : '';
  current = nameOk(name) ? name : null;
  return current;
}

export function saveName(raw: string): string | null {
  const name = cleanName(raw);
  if (!nameOk(name)) return null;
  current = name;
  RundotGameAPI.appStorage.setItem(KEY, name).catch(() => undefined);
  return name;
}
