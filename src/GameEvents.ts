import type { DailyJobs } from './jobs';
import type { DailyState } from './daily';
import type { FriendList, Ping } from './Friends';
import type { Lobby } from './Online';
import type { Ranking } from './ranking';
import type { Career } from './tracks';
import type { MedalTimes, Tier } from './medals';

export type GameState = 'loading' | 'ready' | 'playing' | 'paused' | 'gameover';
/** Laptop: full effects and keyboard. Phone: lighter effects and on-screen buttons. */
export type Mode = 'laptop' | 'phone';

export interface Rating {
  title: string;
  detail: string;
  level: number; // -1 bad, 0..3 good, 4 for set pieces (avalanche, new zone)
  /** Its own colour: how good the landing was. */
  tone?: 'sloppy' | 'nice' | 'huge' | 'insane' | 'zero' | 'perfect';
}

export interface RacerInfo {
  name: string;
  color: string;
  distance: number;
  x: number;
  yaw: number;
  /** An empty place in an online race. */
  away: boolean;
  /** Where to draw the name tag, 0..1 across the view. Null when off screen. */
  tag: { x: number; y: number } | null;
  /** What they are shouting right now. */
  say: string;
  /** Letters of it typed out so far. */
  shown: number;
}

/** A rival's line shown as a subtitle: they are off screen, or calling in over the radio. */
export interface TalkLine {
  name: string;
  color: string;
  text: string;
  shown: number;
  radio: boolean;
}

/** Co-driver callout: the next thing on the course. */
export interface Callout {
  type: 'ramp' | 'bigRamp' | 'logs' | 'crevasse' | 'gates' | 'tunnel' | 'bends' | 'cable';
  distance: number; // metres away
  /** Bends: the top speed that holds the line through them. */
  limit?: number;
}

/** Sent every frame. The HUD writes this straight to the DOM, never to React state. */
export interface Tick {
  /** One thing to try right now, shown until it is done. */
  /** Whoever you are watching, or empty when you are the one racing. */
  watching: string;
  hint: 'steer' | 'jump' | 'rocket' | 'drift' | 'trick' | 'look' | 'hit' | 'ghost' | 'rival' | 'hex' | 'fly' | null;
  /** The eagle has someone behind you. Worth a look back. */
  eagle: boolean;
  /** Eagle chase: how close the next strike is (0..1) and how many you have dodged. Null on every other course. */
  hunt: { threat: number; dodged: number } | null;
  /** Film bars are up for a big trick. */
  cine: boolean;
  course: string;
  phase: 'intro' | 'grid' | 'run' | 'finish';
  /** Nearest racer in a race: positive seconds when they lead you, negative when you lead them. */
  gap: { name: string; seconds: number } | null;
  speed: number; // m/s
  distance: number;
  score: number;
  combo: number;
  airborne: boolean;
  clearance: number;
  landingError: number; // radians, positive = nose too high
  /** Live trick name while in the air, or an empty string. */
  trick: string;
  trickPoints: number;
  boosting: boolean;
  braking: boolean;
  tucking: boolean;
  rage: number; // 0..1 adrenaline
  raging: number; // 0..1 share of the active burst left, 0 when off
  /** 0..1 recharge of the mid-air rocket. 1 is ready. */
  rocket: number;
  shield: number;
  /** 0..1 of the hover: what is left while gliding, or how far it has recharged. */
  hover: number;
  hovering: boolean;
  /** 0..1 slow motion in the bank. */
  focus: number;
  focusing: boolean;
  /** Steering thumb on a touch screen: where it rests and how far it has moved. */
  stick: { x: number; y: number; dx: number } | null;
  /** Metres between you and the avalanche. Null when there is none. */
  avalanche: number | null;
  /** 0..1 of the ride left while surfing the avalanche, else 0. */
  surfing: number;
  /** Nosedive and ice dive: which button prompt is up (save the nosedive, or jump to boost up out of the ice), how close the
   * save window is to the snow (0..1), and how much of the 400 km/h fling is left (0..1). */
  dive: { cue: 'save' | 'jump' | 'none'; timing: number; fling: number };
  /** Race clock in seconds and metres to the line. Null on the endless run. */
  race: { time: number; left: number } | null;
  next: Callout | null;
  zone: number;
  place: number;
  racers: RacerInfo[]; // player first
  talk: TalkLine | null;
  /** Letters of T-A-L-O-N lit so far, or -1 where there are no tricks (gliding). */
  letters: number;
  /** The whole word is spelled: rocket boost for the rest of the run. */
  talon: boolean;
  /** A near miss to pop up, with a number that changes for each new one. */
  near: { text: string; id: number } | null;
  /** Rewind on offer after a crash: 'race' (no limit, the clock runs on), the number left on the endless run, or 'running' while the tape goes back. */
  rewind: string | null;
}

export interface RunResult {
  score: number;
  distance: number;
  best: number;
  isBest: boolean;
  reason: string;
  place: number;
  thrown: number; // metres the ragdoll flew
  bestTrick: string;
  /** Set when this was a race. */
  race: RaceResult | null;
}

export interface RaceResult {
  /** Today's race, ranked against everyone. */
  daily: boolean;
  track: string;
  time: number;
  bestTime: number;
  newBest: boolean;
  /** Finishing order, fastest first. Real people have an id, so you can add them. */
  order: { name: string; time: number; you: boolean; id?: string }[];
  /** Gliding: rings flown through, out of how many, and the medal they earned. */
  rings?: [number, number];
  place?: number;
  /** Raced against real people. */
  online: boolean;
  /** Name of the track this result just opened, if any. */
  opened: string | null;
  /** You reached the line, so this run can go to friends as a "beat my time" link. */
  shareable?: boolean;
  /** The friend whose ghost you raced from their link, and their time. */
  vs?: { name: string; time: number };
  /** Eagle chase: got away or got taken, dives dodged (and how many by a feather), how far you got. */
  hunt?: { escaped: boolean; dodged: number; close: number; distance: number; length: number };
  /** This win was the one that earned the reindeer sleigh. */
  sleigh?: boolean;
  /** Time medal this run earned, the best you held before it, and the times for each. Not on gliding or the eagle chase. */
  medal?: { tier: Tier; was: Tier; times: MedalTimes };
  /** Recording the Hex times, and this run was kept as the new record here. */
  hexSaved?: boolean;
  /** Today's track finished: the daily streak, and whether this run added to it. */
  streak?: { days: number; extended: boolean };
}

export type MenuMove = 'up' | 'down' | 'back' | 'ride';

export type GameEventMap = {
  ranking: Ranking | null;
  career: Career;
  stateChange: GameState;
  /** Keyboard and controller moves on the menus. */
  menu: MenuMove;
  rating: Rating;
  /** Show or hide everything on screen but the mountain. */
  clean: undefined;
  tick: Tick;
  result: RunResult;
  /** The online lobby changed. Null when you leave it. */
  lobby: Lobby | null;
  friends: FriendList;
  ping: Ping;
  jobs: DailyJobs;
  daily: DailyState;
};

type Handler<T> = (data: T) => void;

export class GameEventEmitter {
  private listeners = new Map<keyof GameEventMap, Set<Handler<any>>>();

  on<K extends keyof GameEventMap>(event: K, handler: Handler<GameEventMap[K]>): void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler);
  }

  off<K extends keyof GameEventMap>(event: K, handler: Handler<GameEventMap[K]>): void {
    this.listeners.get(event)?.delete(handler);
  }

  emit<K extends keyof GameEventMap>(event: K, data: GameEventMap[K]): void {
    this.listeners.get(event)?.forEach((fn) => fn(data));
  }

  removeAll(): void {
    this.listeners.clear();
  }
}
