/**
 * The contract between the open mountain (src/alpine) and the interface (src/App.tsx, src/ui).
 * The game never imports React. The interface never touches the scene.
 */

import type { CustomMap, PieceKind } from './custom';

/** What you can do on the open mountain. Racing stays in GameScene on its own courses. */
export type AlpineMode = 'freeride' | 'freestyle' | 'challenge' | 'endless' | 'custom';
export type AlpineRide = 'skis' | 'sledge';
export type Intensity = 'relaxed' | 'normal' | 'expert' | 'extreme';
export type Light = 'golden' | 'day' | 'overcast' | 'storm' | 'aurora';
export type Quality = 'auto' | 'low' | 'medium' | 'high';

/** Where a run starts. Shown on the mountain selection screen. */
export interface Region {
  id: 'alpine-peaks' | 'forest-run' | 'ski-resort' | 'the-summit' | 'backcountry';
  name: string;
  about: string;
  /** Metres above the sea at the drop in, and metres of descent below it. */
  altitude: number;
  drop: number;
}

export interface ChallengeInfo {
  id: string;
  name: string;
  about: string;
  region: Region['id'];
  /** 'gates': reach every gate against the clock (seconds). 'points': trick score before time runs out. */
  kind: 'gates' | 'points';
  /** Bronze, silver, gold. Seconds for gates (lower is better), points for tricks (higher is better). */
  medals: [number, number, number];
}

export interface StartOptions {
  mode: AlpineMode;
  region: Region['id'];
  ride: AlpineRide;
  intensity: Intensity;
  light: Light;
  /** Set for mode 'challenge'. */
  challenge?: string;
  /** Set for mode 'custom': the map, and the name its best time is kept under. No name while its maker is trying it out. */
  map?: CustomMap;
  mapId?: string;
}

/** 'making': building a map. 'menu': the live backdrop behind the menus. 'dropin': the short camera move before control is yours. */
export type AlpineState = 'off' | 'loading' | 'menu' | 'making' | 'dropin' | 'riding' | 'crashed' | 'paused' | 'finished';

/** Which way the backdrop camera looks behind each menu page. It glides between them. */
export type MenuView = 'play' | 'customise' | 'progression' | 'multiplayer' | 'settings' | 'mountain';

/** Sent every frame while riding. Write it straight to the DOM, never to React state. */
export interface AlpineTick {
  kmh: number;
  /** 0..1 around the speed arc. */
  arc: number;
  /** 0..1 in the rush meter, and what you are doing with your speed. */
  rush: number;
  way: 'cruise' | 'push' | 'tuck' | 'brake' | 'slide' | 'boost';
  points: number;
  /** Trick multiplier, 1 when nothing is chained. */
  combo: number;
  /** 0..1 of the time left before the chain is banked. */
  comboLeft: number;
  airborne: boolean;
  /** Seconds in the air so far, 0 on the snow. */
  air: number;
  /** The trick being thrown right now, or ''. */
  trick: string;
  /** Metres above the sea, and metres of descent this run. */
  altitude: number;
  descent: number;
  distance: number;
  /** Seconds: counts up in gate challenges, down in freestyle. Null when nothing is timed. */
  clock: number | null;
  /** The next thing to reach, on screen (0..1 across the view). `edge` when it is out of view and the arrow is pinned. */
  marker: { x: number; y: number; metres: number; edge: boolean; /** Something buried, rather than a gate. */ signal?: boolean } | null;
  /** Gates or checkpoints passed, out of how many. Null when there are none. */
  progress: [number, number] | null;
  /** The slope is about to run out, or the slide is close behind (endless). 0..1. */
  danger: number;
  /** Metres to the avalanche behind you, or null when there is none. */
  slide: number | null;
  ride: AlpineRide;
}

/** One line for the feed at the right: "Front Flip +200". */
export interface FeedLine {
  label: string;
  points: number;
  tone: 'plain' | 'good' | 'great' | 'bad';
}

/** The box at the top left: what this run is about and the one thing to do now. */
export interface Objective {
  title: string;
  text: string;
  done: boolean;
}

export interface AlpineResult {
  mode: AlpineMode;
  challenge?: string;
  points: number;
  distance: number;
  descent: number;
  topSpeed: number; // km/h
  bestTrick: string;
  biggestAir: number; // seconds
  time: number;
  /** 0 none, 1 bronze, 2 silver, 3 gold. Challenges only. */
  medal: 0 | 1 | 2 | 3;
  /** Every gate taken. Custom maps only: a map has to be ridden clean by its maker before it can be posted. */
  clean?: boolean;
  /** Gates not taken, on a custom map. */
  missed?: number;
  best: number;
  newBest: boolean;
  /** Earned by this run, and the level before and after it. */
  xp: number;
  before: Progress;
  after: Progress;
}

export interface Progress {
  level: number;
  /** 0..1 of the way to the next level. */
  into: number;
  xp: number;
  next: number;
  /** Lifetime numbers for the progression page. */
  distance: number;
  descent: number;
  runs: number;
  topSpeed: number;
  biggestAir: number;
  bestTrick: string;
  /** Best medal for each challenge id. */
  medals: Record<string, 0 | 1 | 2 | 3>;
  /** Best endless distance in metres, best freestyle score. */
  endless: number;
  freestyle: number;
  /** How many of each buried thing they have dug up: cache, talon, feather. */
  buried?: Record<string, number>;
  /** Best time on other people's maps, by map. */
  maps?: Record<string, number>;
}

/** What the map maker has in hand. Sent when it changes. */
export interface MakerState {
  map: CustomMap;
  /** The piece about to be put down, or the start gate. */
  tool: PieceKind | 'start' | null;
  /** The piece picked up or pointed at. `share` is how far between its smallest and largest it is. */
  chosen: { kind: PieceKind | 'start'; name: string; share: number | null; turns: boolean } | null;
  undo: boolean;
  redo: boolean;
  gates: number;
  /** Why it cannot be ridden yet. */
  problem: string | null;
}

/** A label standing on the snow while a map is being made, 0..1 across the view. */
export interface Pin {
  x: number;
  y: number;
  text: string;
  tone: 'start' | 'gate' | 'finish';
}

/** Everything the map maker's screen may do. */
export interface MakerApi {
  readonly state: MakerState;
  use(tool: PieceKind | 'start' | null, size?: number): void;
  turn(by: number): void;
  resize(by: number): void;
  remove(): void;
  undo(): void;
  redo(): void;
  clear(): void;
  name(name: string): void;
  light(light: Light): void;
  /** Fly over to a part of the mountain, or back to the start. */
  visit(region: Region['id'] | 'start'): void;
  /** Hold a direction, for screens without keys. */
  zoom(by: number): void;
}

export interface AlpineEvents {
  state: AlpineState;
  tick: AlpineTick;
  feed: FeedLine;
  objective: Objective | null;
  result: AlpineResult;
  progress: Progress;
  /** Whether the record is safely stored. False while it keeps trying. */
  saved: boolean;
  /** 0..1 while the mountain loads. */
  load: number;
  /** Measured once a second, for the performance readout. */
  perf: PerfInfo;
  maker: MakerState;
  /** Every frame while a map is being made. Straight to the DOM. */
  pins: Pin[];
}

export interface PerfInfo {
  fps: number;
  /** Milliseconds: whole frame, script, and graphics chip (0 when the browser hides it). */
  frame: number;
  cpu: number;
  gpu: number;
  calls: number;
  triangles: number;
  chunks: number;
  trees: number;
  scale: number; // share of full resolution being drawn
  quality: Exclude<Quality, 'auto'>;
}

export const REGIONS: Region[] = [
  { id: 'alpine-peaks', name: 'Alpine Peaks', about: 'Open faces above the clouds', altitude: 2090, drop: 1540 },
  { id: 'forest-run', name: 'Forest Run', about: 'Tight lines through old spruce', altitude: 1450, drop: 900 },
  { id: 'ski-resort', name: 'Ski Resort', about: 'Lifts, cabins and marked pistes', altitude: 1030, drop: 490 },
  { id: 'the-summit', name: 'The Summit', about: 'Thin air and nothing flat', altitude: 2330, drop: 1780 },
  { id: 'backcountry', name: 'Backcountry', about: 'Deep powder, no tracks but yours', altitude: 1850, drop: 1300 },
];

export const CHALLENGES: ChallengeInfo[] = [
  { id: 'first-tracks', name: 'First Tracks', about: 'Thread eight gates down the open face', region: 'alpine-peaks', kind: 'gates', medals: [66, 53, 45] },
  { id: 'needle', name: 'Threading the Needle', about: 'Ten tight gates through the trees', region: 'forest-run', kind: 'gates', medals: [58, 48, 41] },
  { id: 'big-air', name: 'Big Air', about: 'Ninety seconds. Go as big as you can', region: 'alpine-peaks', kind: 'points', medals: [2500, 6000, 12000] },
  { id: 'last-light', name: 'Last Light', about: 'Summit to lake before the sun goes', region: 'the-summit', kind: 'gates', medals: [190, 155, 132] },
  { id: 'village-drop', name: 'Village Drop', about: 'Tricks over the rooftops, sixty seconds', region: 'ski-resort', kind: 'points', medals: [1500, 4000, 8000] },
];

export const FRESH_PROGRESS: Progress = {
  level: 1,
  into: 0,
  xp: 0,
  next: 500,
  distance: 0,
  descent: 0,
  runs: 0,
  topSpeed: 0,
  biggestAir: 0,
  bestTrick: '',
  medals: {},
  endless: 0,
  freestyle: 0,
};

/** Everything the interface may call. Implemented by AlpineGame. */
export interface AlpineApi {
  readonly state: AlpineState;
  readonly progress: Progress;
  on<K extends keyof AlpineEvents>(event: K, handler: (data: AlpineEvents[K]) => void): () => void;
  /** Show the live mountain behind the menus, looking the way this page wants. */
  menu(view: MenuView, region?: Region['id'], light?: Light): void;
  start(options: StartOptions): void;
  /** Open the map maker on this map. */
  make(map: CustomMap): void;
  /** A new map at one of the five places: just the start, or with a line of gates to begin from. */
  blank(region: Region['id'], light: Light, gates: boolean): CustomMap;
  readonly maker: MakerApi | null;
  pause(): void;
  resume(): void;
  restart(): void;
  /** The graphics card has been drawing the mountain with plenty of time to spare. */
  readonly strong: boolean;
  /** End the run here and count it. False if there was nothing to count yet. */
  finish(): boolean;
  /** Stop drawing and hand the screen to the races. `menu` or `start` brings it back. */
  sleep(): void;
  /** Colours to wear. Same numbers as OUTFITS in src/models.ts. */
  wear(outfit: { jacket: number; trim: number; trousers: number; pattern?: number; hat?: number }): void;
  setRide(ride: AlpineRide): void;
  setQuality(quality: Quality): void;
  setSound(music: number, effects: number): void;
  setShake(amount: number): void;
  /** On-screen buttons on phones. `steer` is -1..1. */
  touch(input: { steer?: number; jump?: boolean; brake?: boolean; tuck?: boolean; boost?: boolean; trick?: -1 | 0 | 1; flip?: -1 | 0 | 1; grab?: boolean }): void;
  dispose(): void;
}
