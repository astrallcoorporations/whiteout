import type { Section } from './terrain';

/**
 * The two set pieces every race course gets, placed by rule rather than by hand so they move with the course when its
 * other sections change:
 *
 *   chasm  a gap right across the mountain. The eagle swoops low at the lip: grab its talons and it carries you over.
 *          A rope bridge off to one side is the slow way. Fast enough, you can try to jump it.
 *   boss   one huge leap off a kicker over a cliff face, just before the finish. Lands on a long steep hill, or out onto a
 *          frozen lake when one waits at the bottom.
 *
 * To pin a course's pieces by hand, add it to FIXED. Anything not listed there is placed by `placeSetPieces`.
 */

/** Metres across a chasm, lip to lip. */
export const CHASM_LEN = 62.5;
/** Metres the far side of a chasm sits below the near side. */
export const CHASM_DROP = 12;
/** Room kept clear of other sections before a chasm (the eagle's run in) and after it (the landing). */
const CHASM_BEFORE = 55;
const CHASM_AFTER = 35;
const CHASM_APART = 400;
/** Room kept clear before the boss kicker, and at least this far from its landing to the finish line. */
const BOSS_BEFORE = 40;
const BOSS_RUNOUT = 55;
/** Longest and shortest landing hill. Shorter courses with busy endings get a shorter hill. */
const BOSS_LONGEST = 240;
const BOSS_SHORTEST = 110;
/** Extra fall per metre down the landing hill, on top of the mountain's own slope. */
export const BOSS_STEEP = 0.6;
/** Metres the landing hill takes to steepen off the lip, and to flatten onto the run out. */
export const BOSS_EASE_IN = 25;
export const BOSS_EASE_OUT = 50;

export interface SetPieceCourse {
  id: string;
  length: number;
  peaks: number[];
  sections: Section[];
  flying?: boolean;
}

/** Hand-placed pieces by course id. Empty: every course is placed by rule. */
export const FIXED: Record<string, Section[]> = {};

/** A peak throws riders high: keep set pieces off its face and out of where its flights come down. */
const nearPeak = (peaks: number[], from: number, to: number) => peaks.some((p) => to > p - 60 && from < p + 80);

/** Fall of the landing hill: eases in off the lip, holds steep, eases out onto the run out. Total fall for a hill `len` long. */
export const bossDeep = (len: number) => BOSS_STEEP * (len - (BOSS_EASE_IN + BOSS_EASE_OUT) / 2);

/** Sections the boss jump may take the place of when a course has no quiet ending: it is the finale, they are not. */
const GIVES_WAY: Section['type'][] = ['drop', 'bends', 'chicane', 'ice', 'canyon'];

/** Where the boss jump goes, and the sections it replaces. Null if the course has no room for one. */
function placeBoss(c: SetPieceCourse): { boss: Section; drop: Section[] } | null {
  let best: { boss: Section; drop: Section[]; score: number } | null = null;
  for (let end = c.length - BOSS_RUNOUT; end > c.length - 520; end -= 10) {
    for (let len = BOSS_LONGEST; len >= BOSS_SHORTEST; len -= 10) {
      const lip = Math.round((end - len) / 2.5) * 2.5;
      const from = lip - BOSS_BEFORE;
      const to = lip + len;
      if (from < 300 || nearPeak(c.peaks, from, to)) continue;
      // A frozen lake starting at the foot of the hill is where it lands. Any other lake is in the way.
      const lake = c.sections.find((x) => x.type === 'lake' && x.s >= to - 5 && x.s <= to + 15);
      const hit = c.sections.filter((x) => x !== lake && x.s < to + 5 && x.s + x.len > from);
      if (hit.some((x) => !GIVES_WAY.includes(x.type))) continue;
      // Fewest sections replaced, then closest to the finish, then the longest hill.
      const score = hit.length * 1000 + (c.length - end) + (BOSS_LONGEST - len) * 0.6 - (lake ? 40 : 0);
      if (!best || score < best.score) {
        const boss: Section = { type: 'boss', s: lip, len: to - lip, deep: Math.round(bossDeep(to - lip)), kind: lake ? 'lake' : 'cliff' };
        best = { boss, drop: hit, score };
      }
    }
  }
  return best && { boss: best.boss, drop: best.drop };
}

/**
 * Where the eagle glides go: one on a short course, two on a long one, spread down the middle and well apart. Where a
 * course has no quiet stretch left, a chasm may take the place of a cliff drop.
 */
function placeChasms(c: SetPieceCourse, sections: Section[], before: number): { chasms: Section[]; drop: Section[] } {
  const want = c.length >= 2000 ? [0.38, 0.62] : [0.48];
  const out: Section[] = [];
  const drop: Section[] = [];
  for (const share of want) {
    const target = c.length * share;
    for (const swap of [false, true]) {
      let best: { s: number; drop: Section | null } | null = null;
      for (let s = 260; s + CHASM_LEN + CHASM_AFTER < before; s += 5) {
        // Two chasms close together read as one. Keep them well apart.
        if (out.some((k) => Math.abs(k.s - s) < CHASM_APART)) continue;
        if (nearPeak(c.peaks, s - CHASM_BEFORE, s + CHASM_LEN)) continue;
        const from = s - CHASM_BEFORE;
        const to = s + CHASM_LEN + CHASM_AFTER;
        // Sheet ice is the one section a chasm can share: it only takes the grip.
        const hit = [...sections, ...out].filter((x) => x.type !== 'ice' && !drop.includes(x) && x.s < to && x.s + x.len > from);
        if (hit.length > (swap ? 1 : 0) || (swap && hit[0]!.type !== 'drop')) continue;
        if (!best || Math.abs(s - target) < Math.abs(best.s - target)) best = { s, drop: hit[0] ?? null };
      }
      if (!best) continue;
      const s = Math.round(best.s / 2.5) * 2.5;
      out.push({ type: 'chasm', s, len: CHASM_LEN, deep: CHASM_DROP, side: out.length % 2 ? 1 : -1 });
      if (best.drop) drop.push(best.drop);
      break;
    }
  }
  return { chasms: out, drop };
}

/** The course's sections with its chasms and boss jump added, in order down the mountain. */
export function placeSetPieces(c: SetPieceCourse): Section[] {
  if (c.flying || c.length === Infinity) return c.sections;
  if (c.sections.some((x) => x.type === 'chasm' || x.type === 'boss')) return c.sections;
  const fixed = FIXED[c.id];
  if (fixed) return [...c.sections, ...fixed].sort((a, b) => a.s - b.s);
  const placed = placeBoss(c);
  const sections = placed ? c.sections.filter((x) => !placed.drop.includes(x)) : [...c.sections];
  const { chasms, drop } = placeChasms(c, placed ? [...sections, placed.boss] : sections, placed ? placed.boss.s - BOSS_BEFORE : c.length - 200);
  return [...sections.filter((x) => !drop.includes(x)), ...chasms, ...(placed ? [placed.boss] : [])].sort((a, b) => a.s - b.s);
}
