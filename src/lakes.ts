import type { Section } from './terrain';

/**
 * Frozen lakes on the career tracks, by track id. Each sits in a quiet stretch between the other sections, clear of
 * peaks, features, secret lanes and the finish. Kept apart from the track list so other changes to the tracks merge cleanly.
 */
export const LAKES: Record<string, Section[]> = {
  'first-light': [{ type: 'lake', s: 1240, len: 110 }],
  timberline: [{ type: 'lake', s: 1680, len: 110 }],
  'polar-night': [{ type: 'lake', s: 1890, len: 110 }],
  'deep-blue': [{ type: 'lake', s: 2040, len: 110 }],
  'ember-descent': [{ type: 'lake', s: 1080, len: 110 }],
  'the-collapse': [{ type: 'lake', s: 1910, len: 110 }],
  'glass-serpent': [{ type: 'lake', s: 2560, len: 110 }],
  'eagles-nest': [{ type: 'lake', s: 1450, len: 110 }],
};

/** The track's own sections plus its lakes, in order down the mountain. */
export const withLakes = (id: string, sections: Section[]): Section[] =>
  [...sections, ...(LAKES[id] ?? []).filter((k) => !sections.some((x) => x.type === 'lake' && x.s === k.s))].sort((a, b) => a.s - b.s);
