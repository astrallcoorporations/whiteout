/** Everything said between the players and the room. Kept free of game code, so the server bundle stays tiny. */
export interface Seat {
  id: string;
  name: string;
  look: number; // index into OUTFITS
  sled: boolean;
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

export const FLAG = { grounded: 1, tuck: 2, braking: 4, dead: 8, cable: 16, left: 32 } as const;

export const RACE_TRACKS = 8;
export const MAX_RACERS = 4;

export type ToServer =
  | { type: 'ready'; name: string; look: number; sled: boolean; hold: boolean }
  | { type: 'go' }
  | { type: 'ride'; state: RideState }
  | { type: 'hit'; to: string; side: number }
  | { type: 'done'; time: number };

export type ToClient =
  | { type: 'lobby'; seats: Seat[]; track: number; goAt: number | null; racing: boolean }
  | { type: 'start'; track: number; at: number; racers: Seat[] }
  | { type: 'rider'; id: string; state: RideState }
  | { type: 'struck'; side: number }
  | { type: 'finished'; id: string; time: number }
  | { type: 'gone'; id: string };

export type Protocol = ToServer | ToClient;
