/** Everything said between the players and the room. Kept free of game code, so the server bundle stays tiny. */
export interface Seat {
  id: string;
  name: string;
  look: number; // index into OUTFITS
  sled: boolean;
  /** The sledge is Santa's, with the reindeer in front. */
  sleigh: boolean;
  /** Waiting at the gate for the next start. */
  ready: boolean;
}

/** Where a racer is right now. `t` is seconds since the start, by the server's clock. */
export interface RideState {
  t: number;
  p: [number, number, number];
  v: [number, number, number];
  yaw: number;
  pitch: number;
  steer: number;
  flags: number;
  move: string;
}

export const FLAG = { grounded: 1, tuck: 2, braking: 4, dead: 8, cable: 16, left: 32, wings: 64, chute: 128 } as const;

export const RACE_TRACKS = 8;
export const MAX_RACERS = 4;
/** Racers and everyone watching them. */
export const MAX_SEATS = 10;
export const EMOTES = ['GG!', 'Nice one!', 'Hahaha!', 'Catch me!'];

export type ToServer =
  | { type: 'ready'; look: number; sled: boolean; sleigh: boolean }
  | { type: 'go' }
  /** The line dropped and came back: say again whatever was missed. */
  | { type: 'back' }
  | { type: 'ride'; state: RideState }
  | { type: 'hit'; to: string; side: number }
  | { type: 'done'; time: number }
  | { type: 'emote'; n: number };

export type ToClient =
  | { type: 'lobby'; seats: Seat[]; track: number; goAt: number | null; racing: boolean }
  | { type: 'start'; track: number; at: number; racers: Seat[] }
  /** The same race, for somebody who is not in it. */
  | { type: 'watch'; track: number; at: number; racers: Seat[] }
  | { type: 'shout'; id: string; n: number }
  | { type: 'rider'; id: string; state: RideState }
  | { type: 'struck'; side: number }
  | { type: 'finished'; id: string; time: number }
  | { type: 'gone'; id: string };

