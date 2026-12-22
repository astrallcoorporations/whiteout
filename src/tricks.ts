export type TrickWay = 'up' | 'down' | 'left' | 'right' | 'grab' | 'special' | 'any';
export type TrickPose = 'tuck' | 'tail' | 'mute' | 'safety' | 'spread' | 'daffy' | 'superman' | 'kickflip' | 'nohands';

/** One complete trick. It always finishes square, so the only way to spoil it is to run out of sky. */
export interface Move {
  name: string;
  time: number; // seconds
  points: number;
  pose: TrickPose;
  /** Whole turns round each axis. Left and right tricks are mirrored when they start. */
  spin?: number;
  flip?: number; // positive is backwards
  roll?: number;
  /** Turns of the sledge on its own, under the rider. */
  board?: number;
}

type MoveSet = Record<TrickWay, Move[]>;

// Biggest first: the rider throws the largest one there is time for.
const SPREAD: Move = { name: 'Spread Eagle', time: 0.55, points: 120, pose: 'spread' };
const DAFFY: Move = { name: 'Daffy', time: 0.5, points: 100, pose: 'daffy' };
const DOUBLE_BACK: Move = { name: 'Double Backflip', time: 1.3, points: 700, pose: 'tuck', flip: 2 };
const BACK: Move = { name: 'Backflip', time: 0.8, points: 300, pose: 'tuck', flip: 1 };

const skiSpins: Move[] = [
  { name: '720 Mute', time: 1.15, points: 520, pose: 'mute', spin: 2 },
  { name: '360 Tail', time: 0.7, points: 240, pose: 'tail', spin: 1 },
  DAFFY,
];

export const SKI_MOVES: MoveSet = {
  up: [{ name: 'Double Frontflip', time: 1.3, points: 750, pose: 'tuck', flip: -2 }, { name: 'Frontflip', time: 0.8, points: 320, pose: 'tuck', flip: -1 }, SPREAD],
  down: [DOUBLE_BACK, BACK, SPREAD],
  left: skiSpins,
  right: skiSpins,
  // A hand on the ski. Each press of grab takes the next one along.
  grab: [
    { name: 'Mute Grab', time: 0.9, points: 320, pose: 'mute' },
    { name: 'Tail Grab', time: 0.75, points: 260, pose: 'tail' },
    { name: 'Safety Grab', time: 0.55, points: 180, pose: 'safety' },
  ],
  special: [{ name: 'Cork 1080', time: 1.5, points: 1000, pose: 'mute', spin: 3, flip: 1 }, { name: 'Cork 360', time: 0.85, points: 420, pose: 'tail', spin: 1, flip: 1 }, DAFFY],
  any: [{ name: 'Cork 720', time: 1.25, points: 650, pose: 'mute', spin: 2, flip: 1 }, BACK, SPREAD, DAFFY],
};

const SUPERMAN: Move = { name: 'Superman', time: 0.65, points: 200, pose: 'superman' };
const NO_HANDS: Move = { name: 'No Hander', time: 0.45, points: 90, pose: 'nohands' };
const rolls: Move[] = [
  { name: 'Double Barrel Roll', time: 1.2, points: 560, pose: 'tuck', roll: 2 },
  { name: 'Barrel Roll', time: 0.72, points: 260, pose: 'tuck', roll: 1 },
  NO_HANDS,
];

export const SLED_MOVES: MoveSet = {
  up: [{ name: 'Superman Frontflip', time: 1.15, points: 620, pose: 'superman', flip: -1 }, SUPERMAN, NO_HANDS],
  down: [DOUBLE_BACK, BACK, NO_HANDS],
  left: rolls,
  right: rolls,
  grab: [{ name: 'Superman Hold', time: 1, points: 350, pose: 'superman' }, SUPERMAN, NO_HANDS],
  special: [{ name: 'Double Kickflip', time: 1.1, points: 600, pose: 'kickflip', board: 2 }, { name: 'Kickflip', time: 0.75, points: 320, pose: 'kickflip', board: 1 }, NO_HANDS],
  any: [{ name: 'Double Kickflip', time: 1.1, points: 600, pose: 'kickflip', board: 2 }, { name: 'Kickflip', time: 0.75, points: 320, pose: 'kickflip', board: 1 }, SUPERMAN, NO_HANDS],
};

/** The biggest trick this way that fits in `air` seconds, preferring ones not yet done on this jump. */
export function pickMove(sled: boolean, way: TrickWay, air: number, done: string[], greedy = false): Move | null {
  // Asking for a trick by name may cut it a little fine. The free choice never does.
  const spare = way === 'any' ? 1.06 : 0.97;
  const fits = (sled ? SLED_MOVES : SKI_MOVES)[way].filter((m) => m.time * spare < air);
  // Asked for by key with too little sky left: you get it anyway, and you get what you deserve.
  if (!fits.length && greedy && air > 0.28) return (sled ? SLED_MOVES : SKI_MOVES)[way].slice(-2)[0] ?? null;
  return fits.find((m) => !done.includes(m.name)) ?? fits[0] ?? null;
}
