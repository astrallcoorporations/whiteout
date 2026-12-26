import type { Light } from './types';

/**
 * A map somebody made: where the run starts, and everything they put on the mountain.
 * Plain numbers, small enough to post, and checked piece by piece when it comes back from a stranger.
 */
export type PieceKind = 'gate' | 'surprise' | 'jump' | 'roller' | 'mound' | 'bowl' | 'pipe' | 'fir' | 'grove' | 'rock' | 'glade' | 'cabin' | 'flag';

export interface Piece {
  kind: PieceKind;
  x: number;
  z: number;
  /** Which way it faces. 0 is north, down the mountain. */
  yaw: number;
  size: number;
}

export interface CustomMap {
  version: 1;
  name: string;
  light: Light;
  start: { x: number; z: number; yaw: number };
  pieces: Piece[];
  /** Seconds the maker took to ride it clean. 0 until they have, and again after every change. */
  time: number;
}

interface Spec {
  name: string;
  /** Smallest and largest. The same number twice for one that has only one size. */
  sizes: [number, number];
  turns: boolean;
}

export const PIECES: Record<PieceKind, Spec> = {
  gate: { name: 'Gate', sizes: [0.6, 1.8], turns: true },
  surprise: { name: 'Buried surprise', sizes: [1, 1], turns: false },
  jump: { name: 'Jump', sizes: [0.6, 2.4], turns: true },
  roller: { name: 'Rollers', sizes: [0.6, 1.8], turns: true },
  mound: { name: 'Mound', sizes: [0.4, 2.2], turns: false },
  bowl: { name: 'Bowl', sizes: [0.4, 2.2], turns: false },
  pipe: { name: 'Half-pipe', sizes: [0.7, 1.8], turns: true },
  fir: { name: 'Fir', sizes: [0.4, 1.5], turns: false },
  grove: { name: 'Grove', sizes: [0.6, 2], turns: false },
  rock: { name: 'Rock', sizes: [0.3, 1.8], turns: true },
  glade: { name: 'Clearing', sizes: [0.4, 3], turns: false },
  cabin: { name: 'Cabin', sizes: [0.8, 1.3], turns: true },
  flag: { name: 'Flag', sizes: [1, 1], turns: true },
};

export const LIMITS = { pieces: 120, gates: 24, surprises: 12, name: 28 };
/** The part of the mountain you may build on. */
export const GROUND = { x0: -1500, x1: 1600, z0: -2380, z1: 2420 };

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const LIGHTS: Light[] = ['golden', 'day', 'overcast', 'storm', 'aurora'];

/** Gates in the order they are ridden: down the mountain. The last one is the finish. */
export const gatesOf = (map: CustomMap): Piece[] => map.pieces.filter((p) => p.kind === 'gate').sort((a, b) => b.z - a.z);

/** What still stops this map from being ridden, in words for whoever is making it. */
export function problemWith(map: CustomMap): string | null {
  const gates = gatesOf(map);
  if (!gates.length) return 'Place a gate. The last one down the hill is the finish';
  if (gates[0]!.z > map.start.z - 12) return 'Every gate has to be below the start';
  if (map.start.z - gates[gates.length - 1]!.z < 120) return 'Too short. Put the finish further down the hill';
  return null;
}

/** Medals for riding somebody else's map: match the maker for gold. */
export const medalTimesOf = (map: CustomMap): [number, number, number] => [hundredths(map.time * 1.4), hundredths(map.time * 1.15), hundredths(map.time)];

/** Times on maps count in hundredths, the same as they are shown, so an equal time is an equal time. */
export const hundredths = (t: number) => Math.round(t * 100) / 100;

/** Letters, numbers and plain marks, one space at a time. */
export const cleanTitle = (raw: string) =>
  raw
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _.,!?'&()-]/gu, '')
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, LIMITS.name);

/** Read a map from storage or from a stranger. Null when it is not one; anything out of bounds is brought back in. */
export function readMap(raw: unknown): CustomMap | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, a: number, b: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : or);
  const s = r['start'] as Record<string, unknown> | undefined;
  if (r['version'] !== 1 || !s || typeof s !== 'object' || !Array.isArray(r['pieces'])) return null;
  const left: Partial<Record<PieceKind, number>> = { gate: LIMITS.gates, surprise: LIMITS.surprises };
  const pieces: Piece[] = [];
  for (const v of r['pieces'].slice(0, LIMITS.pieces) as unknown[]) {
    if (!v || typeof v !== 'object') continue;
    const p = v as Record<string, unknown>;
    const kind = p['kind'] as PieceKind;
    if (typeof kind !== 'string' || !Object.keys(PIECES).includes(kind)) continue;
    if (left[kind] !== undefined && left[kind]-- <= 0) continue;
    const [lo, hi] = PIECES[kind].sizes;
    pieces.push({ kind, x: num(p['x'], GROUND.x0, GROUND.x1, 0), z: num(p['z'], GROUND.z0, GROUND.z1, 0), yaw: num(p['yaw'], -7, 7, 0), size: num(p['size'], lo, hi, 1) });
  }
  return {
    version: 1,
    name: cleanTitle(typeof r['name'] === 'string' ? r['name'] : '').trim() || 'Untitled',
    light: LIGHTS.includes(r['light'] as Light) ? (r['light'] as Light) : 'golden',
    start: { x: num(s['x'], GROUND.x0, GROUND.x1, 0), z: num(s['z'], GROUND.z0, GROUND.z1, 0), yaw: num(s['yaw'], -7, 7, 0) },
    pieces,
    time: num(r['time'], 0, 3600, 0),
  };
}

/** Rounded to the centimetre, so a map is a few kilobytes and not a few hundred. */
export function packMap(map: CustomMap): CustomMap {
  const n = (v: number) => Math.round(v * 100) / 100;
  const at = <T extends { x: number; z: number; yaw: number }>(p: T): T => ({ ...p, x: n(p.x), z: n(p.z), yaw: n(p.yaw) });
  return { ...map, name: map.name.trim(), start: at(map.start), pieces: map.pieces.map((p) => ({ ...at(p), size: n(p.size) })), time: Math.round(map.time * 1000) / 1000 };
}
