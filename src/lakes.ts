import type { Section } from './terrain';

/**
 * Frozen lakes on the career tracks, by track id. Each sits in a quiet stretch between the other sections, clear of
 * peaks, features, secret lanes and the finish. Kept apart from the track list so other changes to the tracks merge cleanly.
 */
export const LAKES: Record<string, Section[]> = {
  'first-light': [{ type: 'lake', s: 1150, len: 120 }],
  timberline: [{ type: 'lake', s: 1440, len: 120 }],
  'polar-night': [{ type: 'lake', s: 1655, len: 110 }],
  'deep-blue': [{ type: 'lake', s: 1960, len: 110 }],
  'ember-descent': [{ type: 'lake', s: 1170, len: 120 }],
  'the-collapse': [{ type: 'lake', s: 1790, len: 120 }],
  'glass-serpent': [{ type: 'lake', s: 2400, len: 120 }],
  'eagles-nest': [{ type: 'lake', s: 1390, len: 120 }],
};

/** The track's own sections plus its lakes, in order down the mountain. */
export const withLakes = (id: string, sections: Section[]): Section[] =>
  [...sections, ...(LAKES[id] ?? []).filter((k) => !sections.some((x) => x.type === 'lake' && x.s === k.s))].sort((a, b) => a.s - b.s);
