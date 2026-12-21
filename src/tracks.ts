import { OUTRUN, type Course, type Section } from './terrain';
import { withLakes } from './lakes';
import { placeSetPieces } from './setPieces';

export interface Track extends Course {
  name: string;
  /** One line for the menu. */
  about: string;
  /** Finish times in seconds that the three rivals ski to: first, second and third place. */
  pace: [number, number, number];
  /** The daily track's condition for the day, like ice or an early avalanche. */
  twist?: string;
}

/** Eight races. Each one brings something new, then mixes it with what came before. A top-three finish opens the next. */
export const TRACKS: Track[] = [
  {
    id: 'first-light', name: 'First Light', about: 'Big jumps and one big surprise', seed: 1, zone: 0, bend: 0.7, hazard: 0, length: 1400,
    slideAt: 850, slidePace: 29, peaks: [760], mix: ['ramp', 'bigRamp'], pace: [28.5, 31, 35],
    sections: [{ type: 'routes', s: 400, len: 190, deep: 24, side: 1 }, { type: 'drop', s: 980, len: 90, deep: 42 }, { type: 'secret', s: 150, len: 170, side: -1, kind: 'pines' }],
  },
  {
    id: 'timberline', name: 'Timberline', about: 'Over, under or by cable car. Then run', seed: 5, zone: 0, bend: 1.05, hazard: 1, length: 1600,
    slideAt: 770, slidePace: 33, peaks: [1000], mix: ['ramp', 'logs'], pace: [42, 47, 54],
    sections: [{ type: 'chicane', s: 260, len: 140 }, { type: 'routes', s: 600, len: 200, deep: 24, side: -1 }, { type: 'bends', s: 1240, len: 180, side: 1 }, { type: 'secret', s: 330, len: 170, side: -1, kind: 'pines' }],
  },
  {
    id: 'polar-night', name: 'Polar Night', about: 'Sheet ice under the northern lights', seed: 9, zone: 1, bend: 1.2, hazard: 0.9, length: 1800,
    slideAt: 780, slidePace: 35, peaks: [930], mix: ['ramp', 'gates', 'bigRamp', 'logs'], pace: [42, 46, 52],
    sections: [{ type: 'ice', s: 330, len: 110 }, { type: 'routes', s: 590, len: 180, deep: 26, side: 1 }, { type: 'ice', s: 1250, len: 110 }, { type: 'bends', s: 1450, len: 180, side: -1 }, { type: 'secret', s: 900, len: 210, side: 1, kind: 'ice' }],
  },
  {
    id: 'deep-blue', name: 'Deep Blue', about: 'Canyons and crevasses', seed: 14, zone: 1, bend: 1, hazard: 1.3, length: 2100,
    slideAt: 830, slidePace: 36, peaks: [1300], mix: ['ramp', 'crevasse', 'gates', 'bigRamp'], pace: [47, 51, 58],
    sections: [{ type: 'canyon', s: 340, len: 200 }, { type: 'routes', s: 700, len: 190, deep: 38, side: -1 }, { type: 'ice', s: 1000, len: 120 }, { type: 'canyon', s: 1500, len: 150 }, { type: 'bends', s: 1740, len: 200, side: 1 }, { type: 'secret', s: 1470, len: 210, side: 1, kind: 'ice' }],
  },
  {
    id: 'ember-descent', name: 'Ember Descent', about: 'High bridges, long drops, no mercy', seed: 22, zone: 2, bend: 1.3, hazard: 1.3, length: 2400,
    slideAt: 960, slidePace: 38, peaks: [880, 1800], mix: ['ramp', 'logs', 'bigRamp', 'gates'], pace: [58, 64, 73],
    sections: [
      { type: 'drop', s: 280, len: 50, deep: 45 }, { type: 'routes', s: 520, len: 200, deep: 30, side: 1 }, { type: 'drop', s: 1060, len: 80, deep: 52 },
      { type: 'bends', s: 1330, len: 240, side: -1 }, { type: 'split', s: 2060, len: 130, side: -1 },
      { type: 'secret', s: 1620, len: 210, side: -1, kind: 'slot' },
    ],
  },
  {
    id: 'the-collapse', name: 'The Collapse', about: 'Everything at once', seed: 31, zone: 2, bend: 1.15, hazard: 1.7, length: 2900,
    slideAt: 920, slidePace: 39, peaks: [1080, 2030, 2620], mix: ['ramp', 'logs', 'crevasse', 'gates', 'bigRamp'], pace: [65, 71, 81],
    sections: [
      { type: 'canyon', s: 250, len: 170 }, { type: 'ice', s: 540, len: 110 }, { type: 'routes', s: 730, len: 190, deep: 30, side: 1 },
      { type: 'drop', s: 1250, len: 80, deep: 50 }, { type: 'bends', s: 1500, len: 240, side: 1 }, { type: 'ice', s: 2180, len: 100 }, { type: 'canyon', s: 2360, len: 130 },
      { type: 'secret', s: 300, len: 210, side: 1, kind: 'slot' },
    ],
  },
  {
    id: 'glass-serpent', name: 'Glass Serpent', about: 'Hairpins on ice. Brake or fly off', seed: 40, zone: 1, bend: 1.2, hazard: 1.4, length: 2600,
    slideAt: 1000, slidePace: 38, peaks: [1650], mix: ['ramp', 'gates', 'bigRamp', 'crevasse'], pace: [68, 75, 86],
    sections: [
      { type: 'bends', s: 300, len: 200, side: 1 }, { type: 'ice', s: 620, len: 120 }, { type: 'routes', s: 840, len: 220, deep: 42, side: -1 },
      { type: 'bends', s: 1240, len: 240, side: -1 }, { type: 'split', s: 1860, len: 120, side: 1 }, { type: 'bends', s: 2120, len: 240, side: 1 },
      { type: 'secret', s: 540, len: 170, side: 1, kind: 'ice' },
    ],
  },
  {
    id: 'eagles-nest', name: "Eagle's Nest", about: 'From the summit, straight down', seed: 47, zone: 0, bend: 1.2, hazard: 1.7, length: 3200,
    slideAt: 1080, slidePace: 40, peaks: [1600, 2650], mix: ['ramp', 'bigRamp', 'logs', 'crevasse', 'gates'], pace: [79, 87, 100],
    sections: [
      { type: 'drop', s: 300, len: 55, deep: 80 }, { type: 'bends', s: 540, len: 220, side: -1 }, { type: 'canyon', s: 860, len: 150 },
      { type: 'drop', s: 1230, len: 100, deep: 75 }, { type: 'bends', s: 1780, len: 240, side: 1 }, { type: 'ice', s: 2140, len: 110 },
      { type: 'routes', s: 2330, len: 200, deep: 32, side: -1 }, { type: 'bends', s: 2810, len: 240, side: -1 },
      { type: 'secret', s: 390, len: 170, side: 1, kind: 'pines' },
    ],
  },
];

// Frozen lakes join each career track's sections, then the eagle's chasms and the boss jump find their places.
for (const t of TRACKS) t.sections = placeSetPieces({ ...t, sections: withLakes(t.id, t.sections) });

const DAY = 86_400_000;
export const dayNumber = (now = Date.now()): number => Math.floor(now / DAY);
/** Whole hours until the next daily track, at least one. */
export const hoursLeft = (now = Date.now()): number => Math.max(1, Math.ceil((DAY - (now % DAY)) / 3_600_000));

const FIRST = ['Frozen', 'Silent', 'Broken', 'Golden', 'Hollow', 'Burning', 'Crooked', 'Northern', 'Sleeping', 'Iron', 'Midnight', 'Falling'];
const SECOND = ['Needle', 'Ladder', 'Serpent', 'Cathedral', 'Anvil', 'Corridor', 'Staircase', 'Crown', 'Gully', 'Whisper', 'Furnace', 'Spine'];

/** One new track a day, built the same way on every device from nothing but the date. */
export function dailyTrack(day: number): Track {
  let n = day * 7919 + 13;
  const roll = () => {
    n = (Math.imul(n, 1103515245) + 12345) >>> 0;
    return (n >>> 8) / 0x1000000;
  };
  for (let i = 0; i < 5; i++) roll();
  const pick = <T,>(list: T[]): T => list[Math.floor(roll() * list.length)]!;
  const kinds: Section['type'][] = ['split', 'ice', 'canyon', 'routes', 'chicane'];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  const sections = [280, 590, 1130, 1420].map((s, i): Section => {
    const type = kinds[i]!;
    const len = type === 'routes' ? 180 : type === 'canyon' ? 150 : 110 + Math.round(roll() * 20);
    return { type, s: s + Math.round(roll() * 20), len, side: roll() < 0.5 ? -1 : 1 };
  });
  const base: Track = {
    id: `daily-${day}`,
    name: `${pick(FIRST)} ${pick(SECOND)}`,
    about: 'A new track every day. Everyone gets the same one',
    seed: 100 + (day % 400),
    zone: day % 3,
    bend: 0.85 + roll() * 0.4,
    hazard: 0.8 + roll() * 0.6,
    length: 1800,
    slideAt: 760,
    slidePace: 35,
    peaks: [900],
    mix: ['ramp', 'bigRamp', 'logs', 'gates'],
    sections,
    pace: [39.5, 43, 49],
  };
  const twist = TWISTS[twistIndex(day)]!;
  const today = twist.apply(base);
  return { ...today, sections: placeSetPieces(today), twist: twist.name, about: twist.about };
}

interface Twist {
  name: string;
  about: string;
  apply: (t: Track) => Track;
}

/** Each day's track also gets one condition, the same for everyone. */
const TWISTS: Twist[] = [
  { name: 'Fresh track', about: 'A new course today. Everyone races the same one', apply: (t) => t },
  {
    name: 'Avalanche day',
    about: 'The slide breaks early and runs hot. Do not look back',
    apply: (t) => ({ ...t, slideAt: 560, slidePace: 38 }),
  },
  {
    name: 'Ice day',
    about: 'Sheet ice all the way down. Brake before the bends',
    apply: (t) => ({ ...t, zone: 1, sections: t.sections.map((x, i) => (i % 2 === 0 ? { ...x, type: 'ice', len: 120 } : x)) }),
  },
  {
    name: 'Canyon day',
    about: 'Canyon after canyon. Stay off the walls',
    apply: (t) => ({ ...t, sections: t.sections.map((x, i) => (i % 2 === 1 ? { ...x, type: 'canyon', len: 150 } : x)) }),
  },
  {
    name: 'Big air',
    about: 'Bigger kickers everywhere. Land clean or lose it',
    apply: (t) => ({ ...t, mix: ['bigRamp', 'bigRamp', 'ramp', 'logs'] }),
  },
  {
    name: 'Long haul',
    about: 'Two and a half kilometres with no let up',
    apply: (t) => ({
      ...t,
      length: 2400,
      peaks: [900, 1700],
      sections: [...t.sections, { type: 'chicane', s: 1830, len: 140 }],
      pace: t.pace.map((p) => Math.round(p * 13.3) / 10) as Track['pace'],
    }),
  },
  { name: 'Hairpins', about: 'Tight bends from top to bottom', apply: (t) => ({ ...t, bend: 1.35 }) },
];

/** Never the same condition two days running. */
function twistIndex(day: number): number {
  const of = (d: number) => ((Math.imul(d, 2246822519) + 7) >>> 0) % TWISTS.length;
  const i = of(day);
  return i === of(day - 1) ? (i + 1) % TWISTS.length : i;
}

export const TODAY: Track = dailyTrack(dayNumber());

/** No snow under you at all: off the edge and down through the rings. */
export const GLIDE: Track = {
  id: 'glide', name: 'Free Fall', about: 'Off the edge on a glider. Thread the rings, do not touch the ground', seed: 3, zone: 2, bend: 1.15, hazard: 0, length: 2100, flying: true,
  slideAt: null, slidePace: 0, peaks: [], mix: [], pace: [40, 45, 50],
  sections: [{ type: 'leap', s: 44, len: 2030, deep: 70 }],
};

/** An older daily track a friend's challenge link brought back for a while. */
let visiting: Track | null = null;
export const visit = (track: Track | null): void => {
  visiting = track;
};

/** Eagle chase: no rivals, no avalanche, just you and the eagle all the way down. */
export const HUNT: Track = {
  id: 'eagle-chase', name: 'Eagle Chase', about: 'It hunts you all the way down. Carve away when it dives', seed: 61, zone: 0, bend: 1.05, hazard: 0.9, length: 2400, hunt: true,
  slideAt: null, slidePace: 0, peaks: [1500], mix: ['ramp', 'bigRamp', 'logs', 'gates'], pace: [60, 66, 75],
  sections: [{ type: 'bends', s: 320, len: 200, side: 1 }, { type: 'canyon', s: 760, len: 150 }, { type: 'ice', s: 1120, len: 110 }, { type: 'bends', s: 1800, len: 220, side: -1 }, { type: 'secret', s: 2040, len: 170, side: 1, kind: 'pines' }],
};
HUNT.sections = placeSetPieces(HUNT);

export const trackById = (id: string): Track | null =>
  TRACKS.find((t) => t.id === id) ?? (id === TODAY.id ? TODAY : id === GLIDE.id ? GLIDE : id === HUNT.id ? HUNT : id === visiting?.id ? visiting : null);
export const courseById = (id: string): Course => trackById(id) ?? OUTRUN;

export interface Career {
  /** Best finishing place and time per track id. */
  results: Record<string, { place: number; time: number }>;
  /** Races lost in a row per track. The mountain goes easier on you each time. */
  losses?: Record<string, number>;
}

/** Three stars for a win, two for second, one for third. */
export const starsOf = (career: Career): number =>
  TRACKS.reduce((sum, t) => sum + Math.max(0, 4 - (career.results[t.id]?.place ?? 4)), 0);

/** Races you need to win before the reindeer sleigh is yours. */
export const SLEIGH_WINS = 3;

/** Races won: first place on a career track. Read from the saved career, so it keeps across visits. */
export const racesWon = (career: Career): number => TRACKS.filter((t) => career.results[t.id]?.place === 1).length;

export const sleighOpen = (career: Career): boolean => racesWon(career) >= SLEIGH_WINS;

/** How much slower the rivals ski after losing here: 1, then up to 14% easier. */
export const mercy = (career: Career, id: string): number => 1 + Math.min(4, career.losses?.[id] ?? 0) * 0.035;

export const unlocked = (career: Career, index: number): boolean =>
  index === 0 || (career.results[TRACKS[index - 1]!.id]?.place ?? 9) <= 3;

/** The first open track without a gold, so there is always an obvious next race. */
export function nextTrack(career: Career): Track {
  const open = TRACKS.filter((_, i) => unlocked(career, i));
  return open.find((t) => !career.results[t.id]) ?? open.find((t) => career.results[t.id]!.place > 1) ?? open[open.length - 1]!;
}

/** How far down the course a rival pacing to `finish` seconds should be. Slow off the line, then steady. */
export function paceDistance(t: number, finish: number, length: number): number {
  const ramp = 2.4;
  const v = length / (finish - ramp);
  return v * (t - ramp * (1 - Math.exp(-t / ramp)));
}

export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${m}:${(seconds - m * 60).toFixed(2).padStart(5, '0')}`;
}
