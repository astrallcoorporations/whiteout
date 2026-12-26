/**
 * The keys on the open mountain, as AlpineGame reads them. The corner of the screen and the settings page both print
 * from here, so a change in the game only has to be written down once.
 */
export const MOUNTAIN_KEYS: { name: string; keys: string[]; /** What the corner of the screen calls it at the start of a run. */ hint?: string }[] = [
  { name: 'Steer, spin in the air', keys: ['A', 'D'] },
  { name: 'Faster: push, then tuck. Front flip in the air', keys: ['W'], hint: 'Faster' },
  { name: 'Slower. Hold it in a turn to drift, let go to shoot out. Back flip in the air', keys: ['S'], hint: 'Slow, drift' },
  { name: 'Boost', keys: ['Shift'], hint: 'Boost' },
  { name: 'Jump, hold for more', keys: ['Space'], hint: 'Jump' },
  { name: 'Grabs', keys: ['Q', 'E'], hint: 'Tricks' },
  { name: 'Look back, hold', keys: ['F'] },
  { name: 'Camera closer or further', keys: ['V'] },
  { name: 'Skis or sledge', keys: ['Tab'], hint: 'Switch vehicle' },
  { name: 'Start over', keys: ['R'] },
  { name: 'Pause', keys: ['Esc'] },
];
