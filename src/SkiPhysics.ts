import { PAD_BOOST, PAD_KICK, PAD_OVERDRIVE, onPad, padsNear } from './boostSnow';
import {
  CHUNK_LEN,
  course,
  GATE_HALF,
  crevasseNear,
  featuresNear,
  gatesOf,
  halfAt,
  inLane,
  lakeAt,
  lakeShore,
  curtainS,
  CURTAIN_SPEED,
  laneFloor,
  secretAt,
  laneCenter,
  laneHole,
  offGroomed,
  SECRET_HALF,
  SECRET_WALL,
  strayAt,
  goldAt,
  goldIndex,
  cableNear,
  deckAt,
  deckLine,
  DECK_HALF,
  groundUnder,
  RING,
  ringsOf,
  sectionsBetween,
  roofAt,
  type Cable,
  height,
  lineX,
  obstaclesIn,
  onIce,
  rampHeight,
  rimHeight,
  sectionAt,
  surfaceHeight,
  trackCenter,
  tunnelAt,
  TUNNEL_HALF,
  TUNNEL_ROOF,
  type Obstacle,
  type Section,
  dropLip,
  ravineHole,
} from './terrain';
import { CAVE_ROOF, inRockBand, LANE, laneX, offLedge, onLane, routeAt, routeRoom } from './shortcuts';
import { pickMove, type Move, type TrickWay } from './tricks';

const GRAVITY = 24;
const STICK = 85; // m/s² the knees can reach down with, to keep the skis on the snow over a roll
const DRAG = 0.003;
const FRICTION = 0.8;
const MAX_SPEED = 64;
const BOOST = 8;
const GOLD_PUSH = 0.55; // each pickup; a full line outruns the avalanche
const BRAKE = 17;
const MIN_BRAKE_SPEED = 7;
const START_SPEED = 17;
const FROST_HEIGHT = 10;

const VALLEY = 32; // metres from the middle of the run you can stray

/** Sideways grip in m/s²: how hard skis can turn before they run wide. Slow down for hairpins, or slide through. */
const GRIP = 62;
const GRIP_DRIFT = 108;
const DEEP_SNOW = 14; // m/s² lost off the groomed run

const JUMP = 7.6; // the full pop, timed off a lip or kicker at speed
/** On plain snow a jump is an ollie: enough to clear a log or a crack, not to take off. */
const OLLIE = 5.4;
/** Speed a pop off a lip needs to reach full height. Slow, it is a hop. */
const POP_SPEED = 28;
/** Seconds after a landing before the legs can pop again. */
const REPOP = 0.3;
const AIR_STEER = 10; // m/s² of sideways shove in the air: you steer the landing, not fly
const JUMP_BUFFER = 0.13; // a press just before landing still counts
const COYOTE = 0.1; // and so does one just after leaving a lip

const AUTO_PUSH = 17; // below this the skier poles along without being asked
// The reindeer sleigh: slow to get going, hard to stop, and it carries its speed everywhere.
const HAUL = 9; // m/s² the reindeer pull with on the flats, fading out as the sleigh gets going
const HAUL_UNTIL = 30;
const SLEIGH_GAIN = 0.65; // share of any speed gained on the snow that the weight lets through
const SLEIGH_LOSS = 0.8; // and of any speed lost
const SLEIGH_TOP = 2; // extra top speed, for keeping the momentum up
const PUSH_LIMIT = 27; // above this poling is useless and holding forward means tuck
const HARD_PUSH = 45; // and this is as fast as tapping can take you
const PUSH_RATE = 1.25; // strokes per second
const PUSH_POWER = 15;

const CARVE_TIME = 1.0; // seconds of hard turning for a full charge
/** m/s² a fully sideways ski scrubs off. A clean carve rides its edge and loses next to nothing; a skid pays for every degree. */
const SKID_SCRUB = 14;
const CARVE_MIN = 0.35; // release earlier than this and nothing happens

const CLEAN_ANGLE = 0.5;
const PERFECT_ANGLE = 0.22;
/** Hands off the stick, the skis drift to within this of the slope: safe, but never perfect. */
const ASSIST_ANGLE = 0.3;

export const ROCKET_TIME = 15; // seconds to recharge the mid-air boost
export const SHIELD_TIME = 17; // seconds for the shield to grow back
export const HOVER_TIME = 18; // seconds to refuel the wings
export const HOVER_LAST = 1.7; // seconds of jet
const CHUTE_SKY = 9; // metres of air a parachute needs to open in
const CHUTE_SINK = 34;
const CHUTE_SPEED = 54;
/** There has to be a real cliff under you before the glider comes out. Ordinary jumps are just jumps. */
export const GLIDER_SKY = 30;
/** Fall further than this with nothing to hold you up and you do not get up again. */
export const DEADLY = 46;
const DRIFT_TIME = 1.1; // seconds of sliding for a full charge
const DRIFT_MIN = 0.28;
const OVERDRIVE = 24; // m/s added to the top speed by a rocket or a turbo
const NEAR_REFILL = 2.2; // seconds a near miss knocks off the rocket recharge, more in a chain
const NEAR_CHAIN = 2.5; // seconds between near misses that keeps a chain going
const TALON_TOP = 7; // m/s on the top speed once T-A-L-O-N is spelled
const TALON_RECHARGE = 5; // and the rocket refills this many times faster
const TALON_BURN = 0.2; // share of a full boost that keeps burning, on the snow
const STUMBLE_GRACE = 1.6; // seconds you cannot be hit again
const RATED_AIR = 1.1; // shorter hops are just hops
/** Seconds of riding the snow between hops before a hop pays in full. Bunny-hopping down a slope is not a line. */
const HOP_REST = 0.9;
/** Ice holds an edge this much less than packed snow: carve it gently or wash out wide. */
const ICE_HOLD = 0.6;

// --- Edges. Real ski balance: lean the body in and the snow pushes back with gravity x tan(lean). ---
/** Radius the skis bend into when laid on edge. They cannot carve a turn tighter than this times cos(lean). */
const SIDECUT = 15;
/** Full lean, in radians from upright (70°, a World Cup GS skier at the apex). Pulls 2.8 g sideways at full stick. */
export const MAX_EDGE = 1.228;
/** Sideways hold of a ski laid right over on corduroy, m/s². A touch more than full lean asks, so a clean carve holds. */
const CARVE_GRIP = 71;

// --- One ski. Every bit of weight on the outside edge: it bites harder and answers quicker, but you are balancing. ---
/** How much more the single loaded edge holds sideways, and how much harder it can be leaned on. */
const ONE_GRIP = 1.2;
const ONE_PULL = 1.14;
/** Ice is where it pays most: one sharp edge cuts in where two skating edges skitter. */
const ONE_ICE = 1.35;
/** The legs roll one ski onto its edge this much quicker than two. */
const ONE_ROLL = 1.45;
/** Seconds of balance on one leg at an easy cruise. Speed, powder and judder all eat into it. */
const ONE_HOLD = 4.5;
/** In powder one ski just sinks: less hold, and the balance goes twice as fast. */
const ONE_POWDER = 0.82;
/** Seconds of shaky two-footed skiing after the balance gives out. */
const WOBBLE = 0.55;
/** Share of full lean a second the knees can roll the skis across. Letting an edge go is quicker than loading one. */
const EDGE_ROLL = 10;
const EDGE_RELEASE = 2.6;
/** Radians a second a flat ski can be swivelled under you. At walking pace every turn is a pivot. */
const PIVOT = 2.3;
/** Seconds the skis stay light after crossing from one edge to the other. */
const UNWEIGHT = 0.22;
export type Snow = 'groomed' | 'powder' | 'ice';

// --- Sledge. No edges to lay over: you steer it by throwing your weight and, when that is not enough, a heel. ---
/** Tightest arc the runners can be flexed into, in metres. Faster than this and a lean only drifts you wide. */
const SLED_FLEX = 12;
/** m/s² a full throw of the body pulls the sledge round with, about 3.5 g: arcade, but it still widens out as the speed climbs. */
const SLED_LEAN = 34;
/** How quickly the weight goes across, as a share of how fast knees roll a ski onto its edge. */
const SLED_SHIFT = 1;
/** Past this much stick the inside heel goes into the snow. */
const HEEL_AT = 0.7;
/** Radians a second a dug-in heel swings the tail round, and the m/s² of speed it costs at full dig. */
const HEEL_TURN = 1.2;
const HEEL_DRAG = 6;
/** The heel is for slow, tight turns. Above this speed nobody puts a foot down; the heel fades in over 12 m/s below it. */
const HEEL_UNTIL = 30;
/** Sideways hold of steel runners, m/s². */
const SLED_GRIP = 58;
/** How each kind of snow takes a pair of runners: sideways hold, drag, how lazily the sledge follows its nose, flex. */
const SLED_SNOW: Record<Snow, { grip: number; drag: number; slide: number; flex: number; heel: number }> = {
  groomed: { grip: 1, drag: 1, slide: 1, flex: 1, heel: 1 },
  // The runners sink: more drag, a softer hold and a wider, floatier line. A heel bites deep.
  powder: { grip: 0.78, drag: 1.22, slide: 1.35, flex: 1.3, heel: 1.25 },
  // Steel on ice runs fast and free, and the tail steps out at the slightest excuse. A heel just skates.
  ice: { grip: 0.42, drag: 0.62, slide: 2.6, flex: 0.9, heel: 0.45 },
};
/** How each kind of snow takes an edge. Groomed corduroy holds; powder floats and smears; ice holds nothing for long. */
const SNOW: Record<Snow, { grip: number; roll: number; scrub: number; track: number; pivot: number }> = {
  groomed: { grip: 1, roll: 1, scrub: 1, track: 1, pivot: 1 },
  powder: { grip: 0.86, roll: 0.62, scrub: 0.5, track: 0.55, pivot: 1.25 },
  ice: { grip: ICE_HOLD, roll: 1.1, scrub: 0.45, track: 0.4, pivot: 0.9 },
};
/** Landing flat from a big drop, the legs soak up this much speed per m/s of impact above SOFT_IMPACT. */
const SOFT_IMPACT = 13;
const HARD_LANDING = 0.009;

export const RAGE_TIME = 4.5;

// --- Nosedive save and ice dive. ---
/** Nose this far under the slope, in radians, and falling: a nosedive. */
const NOSEDIVE = 0.6;
/** Seconds before impact that the save window opens. The last third of it is the perfect bit. */
export const SAVE_WINDOW = 0.55;
/** A nosedive only counts off a real drop: metres of air and seconds of it. */
const SAVE_DROP = 5;
const SAVE_AIR = 0.6;
/** Top speed a saved nosedive flings you to, m/s: 400 km/h, up to 500 for a perfect save off a big drop. */
const FLING_MIN = 111;
const FLING_MAX = 139;
/** Seconds the fling lasts: held flat out for the first part, then bled back to normal. */
export const FLING_TIME = 3.8;
const FLING_HOLD = 0.8;
/** Seconds after a fling before another save pays out. Saves still save you in between. */
const SAVE_REST = 9;
/** Holding the dive key, cracked ice gives way at this speed instead of its own. */
export const RAM_SPEED = 16;
/** Seconds under the lake ice, and how deep the dive goes. */
const UNDER_TIME = 0.75;
const UNDER_DEPTH = 1.9;
/** Coming back up: a plain pop, or the boost-up if jump was pressed. */
const POP_OUT = 6.5;
const BOOST_UP = 12.5;
const DIVE_PUSH = 9;
/** Seconds after the ice gives to hit jump for the boost-up. */
const SPRING_TIME = 0.55;
/** Seconds before another dive can start. */
const DIVE_REST = 1.6;
/** The sledge flies ahead, smashes the ice, and the rider lands back on it: seconds of that hop. */
const THROW_HOP = 5.2;

const CABLE_SPEED = 60; // m/s a cabin works up to with you on it

const HANG = 2; // seconds of free flight before the air stops holding you up
const FLOAT = 0.9; // gravity while a trick is turning, for a little hang time

/** Height of the snow you stand on while riding the avalanche. */
export const CREST = 6;
export const SURF_TIME = 8;

export type Quality = 'perfect' | 'clean' | 'sloppy';
export type CrashReason = 'landing' | 'tree' | 'rock' | 'log' | 'crevasse' | 'avalanche' | 'fall' | 'eagle';

export interface SkiInput {
  steer: number; // -1 left..1 right
  pitch: number; // air: -1 nose down..1 nose up. Ground: below 0 poles, then tucks
  brake?: boolean;
  tempo?: number; // 0..1: how hard the player is working the push key
  jump?: boolean; // true on the step the button goes down
  /** The trick was asked for by name, so there is nobody else to blame. */
  greedy?: boolean;
  /** Air: turn over by hand, -1 forwards..1 backwards, for as long as it is held. */
  flip?: number;
  trick?: TrickWay | null; // air: throw the biggest trick this way that there is time for
  /** Held: all the weight onto the outside ski, the other one lifted. */
  oneSki?: boolean;
  /** True on the step the air-boost button goes down: a short shove forward, once per jump. */
  nudge?: boolean;
  /** The dive key, held: save a nosedive, or shove the skis (or throw the sledge) through ice. */
  dive?: boolean;
}

export type DiveKind = 'lake' | 'curtain';

export type SkiEvent =
  | { type: 'takeoff' }
  | { type: 'jump' }
  | { type: 'push' }
  | { type: 'touch'; impact: number }
  | { type: 'land'; quality: Quality; tier: number; air: number; peak: number; flips: number; points: number; impact: number; trick: string; gain: number }
  | { type: 'close'; points: number; chain: number; kind: 'skim' | 'over' | 'edge' }
  | { type: 'trick'; name: string; done: boolean; count: number }
  | { type: 'gold'; id: number; chain: number }
  | { type: 'carve'; power: number; chain: number }
  | { type: 'surf' }
  | { type: 'surfEnd'; points: number }
  | { type: 'gate'; points: number; chain: number }
  | { type: 'pass'; dx: number }
  | { type: 'smash'; obstacle: Obstacle; points: number }
  | { type: 'board' }
  | { type: 'unboard'; flung: boolean }
  | { type: 'rocket' }
  | { type: 'padBoost'; x: number; s: number; power: number }
  | { type: 'curtain'; s: number; broke: boolean }
  | { type: 'hover' }
  | { type: 'chute' }
  | { type: 'gust' }
  | { type: 'ring'; count: number }
  | { type: 'boss'; phase: 'takeoff' | 'land'; air?: number; points?: number; clean?: boolean }
  | { type: 'drift'; power: number }
  | { type: 'wobble' }
  | { type: 'nudge' }
  | { type: 'stumble'; obstacle: Obstacle | null }
  | { type: 'saveWindow' }
  | { type: 'save'; timing: number; burst: number; perfect: boolean }
  | { type: 'flingEnd'; hit: boolean }
  | { type: 'iceDive'; kind: DiveKind; sled: boolean; x: number; y: number; z: number }
  | { type: 'diveOut'; boosted: boolean; x: number; y: number; z: number }
  | { type: 'diveBoost' }
  | { type: 'crash'; reason: CrashReason; obstacle?: Obstacle };

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Arcade skiing: real gravity, slope acceleration and ballistic jumps, forgiving steering. */
/**
 * How much of a trick's turning is done at `t` (0..1) of its time. The spin carries on at one angular momentum,
 * so it turns faster as the body folds: stretched out it is about two and a half times slower than tucked.
 */
const SPUN = (() => {
  const n = 64;
  const smooth = (a: number, b: number, x: number) => {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const rate = (t: number) => 1 / (1 + 1.5 * (1 - smooth(0, 0.28, t) * (1 - smooth(0.7, 1, t))));
  const sum = [0];
  for (let i = 1; i <= n; i++) sum.push(sum[i - 1]! + rate((i - 0.5) / n) / n);
  return sum.map((v) => v / sum[n]!);
})();

function spun(t: number): number {
  const x = t * (SPUN.length - 1);
  const i = Math.min(SPUN.length - 2, Math.floor(x));
  return SPUN[i]! + (SPUN[i + 1]! - SPUN[i]!) * (x - i);
}

export class SkiPhysics {
  /** Moving obstacles (falling boulders), shared by everyone on the hill. */
  static hazards: Obstacle[] = [];

  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0; // 0 = straight downhill, positive = left
  pitch = 0; // positive = nose up
  grounded = true;
  dead = false;
  airTime = 0;
  peak = 0;
  clearance = 0;
  frost = 0;
  boost = 0;
  combo = 1;
  points = 0;
  braking = false;
  tuck = false;
  /** Stroke position 0..1 while poling, or -1 when not. */
  pushPhase = -1;
  /** Adrenaline, 0..1. Spend a full bar for a few seconds of smashing through things. */
  rage = 0;
  rageTime = 0;

  /** Seconds until the mid-air boost is ready, 0 when it is. */
  rocketWait = 0;
  /** Seconds until the shield is back, 0 when it is up. */
  shieldWait = 0;
  /** Seconds until you can hover again, and seconds left of the one in progress. */
  hoverWait = 0;
  hoverLeft = 0;
  /** Hanging under a parachute. */
  chute = false;
  /** Height above the snow when you were last held up by anything. */
  fallFrom = 0;
  private blown = 0;
  private rings = 0;
  ringsTaken = 0;
  ringsPassed = 0;
  private reached = 0;
  private stalled = 0;
  /** Skis or sledge thrown sideways through a bend, loading up a boost. */
  drifting = false;
  /** 0..1 of the boost waiting for release. */
  charge = 0;
  private sinceTurn = 0;
  /** Seconds of raised top speed from a rocket or a turbo. */
  overdrive = 0;
  /** T-A-L-O-N spelled: rocket boost for the rest of the run. */
  talon = false;
  /** Near misses in a row, and how long since the last one. */
  nearChain = 0;
  private sinceNear = 9;
  /** Where the skis last left the snow, for clearing a crevasse by a whisker. */
  private takeoff = 0;
  /** On a sledge: quicker in a straight line and hard to stop, but it slides wide in the turns. */
  sled = false;
  /** -1..1: a heel dug into the snow on that side to haul the sledge round. Same sign as steer. */
  heel = 0;
  /** 0..1: a rigid sledge just slammed over a roller or into a dip. Fades in a moment. */
  jolt = 0;
  private lastPitch = 0;
  /** On the reindeer sleigh (always with `sled`): heavier, wider in the turns, and it keeps its speed. */
  heavy = false;
  /** A sledge rather than the reindeer sleigh, which keeps its own old handling. */
  get sledge(): boolean {
    return this.sled && !this.heavy;
  }

  /** Sliding on sheet ice: no friction and hardly any edge. */
  icy = false;
  /** Can jump on cable cars. Rivals stick to the snow. */
  daring = false;
  /** Standing on the roof of a cabin: which line, and how far you have leaned off the middle. */
  cable: { line: Cable; off: number; time: number } | null = null;
  private cableRest = 0;
  /** Hanging from the eagle's talons over a chasm: carried along at `speed` until you let go. */
  towed: { lift: number; speed: number; time: number } | null = null;
  /** The boss jump being flown, from its lip until the snow. */
  bossFlight: Section | null = null;
  /** Seconds of not being hittable left after a stumble. */
  grace = 0;

  /** Trick state, reset on every take-off. */
  move: Move | null = null;
  /** 0..1 through the current move. */
  moveAt = 0;
  private moveSide = 1;
  private moves: { name: string; points: number }[] = [];
  private noMove = 0;
  /** Seconds left riding the avalanche, 0 when not. */
  surf = 0;
  /** Set while a wall of snow is passing underneath, so there is something to land on. */
  crestReady = false;
  /** Seconds before another ride on the avalanche can start. */
  private surfRest = 0;
  bestTrick = '';
  bestTrickPoints = 0;

  /** Energy loaded into the edges by a hard turn, 0..1. Let go to slingshot out. */
  carve = 0;
  /** 0..1: how sideways the skis are to where you are going. 0 is a clean carve, 1 a full skid. */
  skid = 0;
  private carveSide = 0;
  private carveChain = 0;
  /** Signed lean of the skis onto their edges, in radians. Same sign as steer: positive is a right turn. */
  edgeAngle = 0;
  /** The same lean as a share of the hardest pull, -1..1. The knees roll this one; the angle follows from it. */
  private edgeAsk = 0;
  /** How hard the turn is pressing you into the snow, in g on top of standing. 0 running straight. */
  load = 0;
  /** 0..1 just after rolling from one edge to the other, while the skis are light. */
  release = 0;
  /** 0..1: the edge is asking more of the snow than it can give and the skis judder. */
  chatter = 0;
  /** The snow under the skis right now. */
  snow: Snow = 'groomed';
  /** All the weight on one ski right now. */
  oneSki = false;
  /** Which ski is up, same sign as steer (positive is the right ski). 0 with both down. */
  lifted = 0;
  /** 0..1 of balance left for skiing on one leg. Comes back with both skis down. */
  balance = 1;
  /** Seconds of shaky skiing left after the balance ran out. */
  wobble = 0;
  /** The air boost has been used on this jump. Back on the snow it is ready again. */
  private nudged = false;
  /** Balance ran out while the button was held: let go before trying again. */
  private spent = false;

  /** -1..1: how far into the turn the edges really are, on the same scale as steer. Lags the stick by the weight transfer. */
  get lean(): number {
    return Math.sign(this.edgeAngle) * (Math.tan(Math.abs(this.edgeAngle)) / Math.tan(MAX_EDGE));
  }
  private sinceCarve = 9;

  private drift = 0; // sideways speed at take-off
  private goldChain = 0;
  private goldMissed = 0;
  private surfPoints = 0;
  private pitchVel = 0;
  private airRotation = 0;
  private jumpBuffer = 0;
  private sinceGround = 0;
  private jumped = false;
  /** Seconds on the snow since the last landing. */
  private snowTime = 0;
  /** 0..1: how much a hop has earned, from the riding done before it. Ramps and lips always earn 1. */
  private hopRest = 1;
  private gateChain = 0;
  private passed = new Set<string>();
  /** Boost streaks already paid out this run. */
  private padsTaken = new Set<string>();

  // --- Nosedive save and ice dive (see the block at the end of the class). ---
  /** 0..1 while the nosedive save window is open, peaking at the perfect moment. 0 when it is shut. */
  saveCue = 0;
  /** Timing (0..1) of a save that is waiting for the snow, or -1. */
  private saving = -1;
  private savingFor = 0;
  private saveRest = 0;
  /** Seconds since the last save landed, for the pull-up animation. -1 before any. */
  savedAgo = -1;
  /** Seconds of the 400-500 km/h fling left, and the speed it started at. */
  fling = 0;
  private flingTop = 0;
  /** An ice dive in progress. Under lake ice on skis the normal physics stops until you come back up. */
  plunge: { kind: DiveKind; t: number; len: number; boosted: boolean; sled: boolean; lake: number } | null = null;
  /** The dive key is down this step. */
  diveHeld = false;
  private diveWas = false;
  private pitchWas = 0;
  private diveRest = 0;
  /** Seconds left to press jump for the boost-up after the ice gives, and since the boost-up fired (-1 before). */
  spring = 0;
  boostedAgo = -1;
  private springLake = -1;
  private boostedLakes = new Set<number>();
  /** Seconds since the sledge was thrown (-1 when it is under you). */
  thrownAgo = -1;

  constructor() {
    this.reset();
  }

  reset(distance = 0, offset = 0, speed = START_SPEED) {
    this.vx = this.yaw = 0;
    this.x = trackCenter(distance) + offset;
    this.z = -distance;
    this.y = surfaceHeight(this.x, this.z);
    this.grounded = true;
    this.pitch = this.slopeAngle();
    this.vy = speed * Math.sin(this.pitch);
    this.vz = -speed * Math.cos(this.pitch);
    this.dead = this.braking = this.tuck = this.jumped = false;
    this.heel = this.jolt = 0;
    this.lastPitch = this.pitch;
    this.snowTime = 1;
    this.hopRest = 1;
    this.airTime = this.peak = this.clearance = this.frost = this.boost = 0;
    this.rage = this.rageTime = this.jumpBuffer = this.sinceGround = this.gateChain = 0;
    this.goldChain = this.goldMissed = this.drift = 0;
    this.hoverWait = this.hoverLeft = this.rocketWait = this.shieldWait = this.grace = this.overdrive = this.charge = 0;
    this.drifting = this.chute = this.talon = false;
    this.nearChain = 0;
    this.sinceNear = 9;
    this.rings = this.ringsTaken = this.ringsPassed = 0;
    this.fallFrom = this.blown = this.reached = this.stalled = 0;
    this.padsTaken.clear();
    this.clearDive();
    this.cable = null;
    this.cableRest = 0;
    this.towed = this.bossFlight = null;
    this.carve = this.carveSide = this.carveChain = 0;
    this.edgeAngle = this.edgeAsk = this.load = this.release = this.chatter = 0;
    this.oneSki = false;
    this.lifted = this.wobble = 0;
    this.balance = 1;
    this.spent = false;
    this.snow = 'groomed';
    this.sinceCarve = 9;
    this.surf = this.surfPoints = this.bestTrickPoints = 0;
    this.crestReady = false;
    this.surfRest = 0;
    this.bestTrick = '';
    this.clearMoves();
    this.combo = 1;
    this.points = 0;
    this.pushPhase = -1;
    this.pitchVel = this.airRotation = 0;
    this.passed.clear();
  }

  /** Back on your skis after a fall in a race, `ahead` metres on: points and adrenaline stay, the clock does not stop. */
  getUp(ahead = 3) {
    const { points, rage, bestTrick, bestTrickPoints, ringsTaken, ringsPassed, talon } = this;
    const to = this.distance + ahead;
    const hole = crevasseNear(to, 3);
    // Off a ravine's spine you would only fall again, so you get up past the end of it.
    const ravine = sectionAt('ravine', to, 0, 0);
    const at = hole ? hole.end + 8 : ravine ? ravine.s + ravine.len + 8 : to;
    this.reset(at, lineX(at) - trackCenter(at), 20);
    Object.assign(this, { points, rage, bestTrick, bestTrickPoints, ringsTaken, ringsPassed, talon });
    this.grace = 2.2;
    if (course.flying) {
      // Set down on the snow you would never get off it again.
      this.y += 42;
      this.grounded = false;
      this.airTime = 1;
      this.vy = 0;
      this.vz = -55;
    }
  }

  /** Add speed along the current direction of travel. */
  push(amount: number) {
    this.scaleVelocity(Math.max(0, 1 + amount / Math.max(5, this.speed)));
  }

  /** A big shove that also lifts the top speed for a while. */
  surge(amount: number) {
    this.overdrive = 3;
    this.boost = Math.max(this.boost, 2);
    this.push(amount);
  }

  addRage(amount: number) {
    if (this.rageTime <= 0) this.rage = Math.min(1, this.rage + amount);
  }

  /** Spend a full adrenaline bar. */
  unleash(): boolean {
    if (this.rage < 1 || this.dead) return false;
    this.rage = 0;
    this.rageTime = RAGE_TIME;
    this.push(10);
    return true;
  }

  kill(reason: CrashReason, obstacle?: Obstacle): SkiEvent {
    this.dead = true;
    return { type: 'crash', reason, obstacle };
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  get distance(): number {
    return Math.max(0, -this.z);
  }

  get score(): number {
    return Math.floor(this.distance + this.points);
  }

  /** Slope along the heading. Ignores ramps when airborne so it is the angle to land at. */
  slopeAngle(): number {
    const f = this.grounded ? this.top : rimHeight;
    const bx = this.x + Math.sin(this.yaw) * 0.6;
    const bz = this.z + Math.cos(this.yaw) * 0.6;
    return Math.atan2(f(this.x, this.z) - f(bx, bz), 0.6);
  }

  /** The snow, or the bridge when you are up on it. */
  private top = (x: number, z: number): number => groundUnder(x, z, this.y);

  /** Solid snow under a point, including the avalanche while riding it. */
  private floor(x: number, z: number): number {
    const g = groundUnder(x, z, this.y, height);
    return this.surf > 0 || this.rideable ? Math.max(g, this.crest(x, z)) : g;
  }

  /** There is a wave to land on, with open sky over it. */
  private get rideable(): boolean {
    return this.crestReady && this.surfRest <= 0 && !tunnelAt(-this.z, 45);
  }

  /** The slide button, held in the air: glide flat and fast until it runs out or you let go. */
  private hoverStep(dt: number, held: boolean, steer: number, events: SkiEvent[], lean = 0) {
    if (!course.flying) return;
    if (this.daring) return this.glideStep(dt, steer, lean, events);
    // Rivals look after themselves.
    if (!this.daring) held = !this.grounded && (this.chute ? this.clearance > 3 : this.clearance > 22 && this.vy < 0);
    if (this.chute) {
      this.chute = !this.grounded && this.clearance > 1.5;
      const flat = Math.hypot(this.vx, this.vz) || 1;
      const k = 1 + (CHUTE_SPEED / flat - 1) * Math.min(1, 1.1 * dt);
      this.vx = this.vx * k + (steer * 24 + Math.sin(this.z / 31) * 7) * dt;
      this.vz *= k;
      // High up it comes down fast, and it flares as the snow arrives.
      this.vy += (-(CHUTE_SINK + this.clearance * 0.5) - this.vy) * Math.min(1, 2.6 * dt);
    }
    if (this.hoverLeft > 0) {
      this.vx += steer * 30 * dt;
      // One press and it looks after itself: glider first, then the parachute opens on its own.
      this.hoverLeft = this.grounded || this.clearance < 5 ? 0 : Math.max(0, this.hoverLeft - dt);
      if (this.hoverLeft <= 0 && this.clearance > CHUTE_SKY) {
        this.chute = true;
        events.push({ type: 'chute' });
      }
      // Settles onto a gentle sink, so the mountain always comes back up to meet you.
      this.vy += (-(14 + this.clearance * 0.3) - this.vy) * Math.min(1, 3.2 * dt);
      this.push(9 * dt);
      return;
    }
    this.hoverWait = Math.max(0, this.hoverWait - dt);
    if (!held || this.grounded || this.chute || this.airTime < 0.15 || this.clearance < (this.daring ? GLIDER_SKY : 20)) return;
    if (!this.daring) {
      // No jets left: the parachute, if there is room for it.
      if (this.clearance < CHUTE_SKY || this.vy > 2) return;
      this.chute = true;
      this.clearMoves();
      events.push({ type: 'chute' });
      return;
    }
    this.clearMoves();
    this.hoverLeft = HOVER_LAST;
    this.hoverWait = HOVER_TIME;
    events.push({ type: 'hover' });
  }

  /**
   * The gliding event. The wings hold you level with the mountain: lean forward to dive and gather speed, back to climb
   * and lose it. Near the bottom the parachute takes over.
   */
  private glideStep(dt: number, steer: number, lean: number, events: SkiEvent[]) {
    if (this.grounded) return;
    if (this.hoverLeft <= 0 && !this.chute) {
      if (this.airTime < 0.25) return;
      events.push({ type: 'hover' });
    }
    const left = course.length - this.distance;
    if (left < 150 && !this.chute) {
      this.chute = true;
      this.hoverLeft = 0;
      events.push({ type: 'chute' });
    }
    const flat = Math.hypot(this.vx, this.vz) || 1;
    const want = this.chute ? 34 : 60 - lean * 26;
    const k = 1 + (want / flat - 1) * Math.min(1, (lean < 0 ? 0.9 : 0.6) * dt * (this.chute ? 2.5 : 1));
    this.vz *= k;
    // Banks into the turn and slides out of it. A breath of wind keeps it alive.
    this.vx += (steer * 38 - this.vx + (trackCenter(this.distance + 3) - trackCenter(this.distance - 3)) * (flat / 6) + Math.sin(this.z / 47) * 1.5) * Math.min(1, 2.6 * dt);
    if (!this.chute) this.hoverLeft = HOVER_LAST;
    // Level means level with the slope. High up there is less and less to climb on.
    const thin = Math.max(0, this.clearance - 62) * 0.8;
    const climb = this.chute ? -this.clearance * 0.42 - 2 : lean * (lean > 0 ? 17 : 24) - thin;
    const slope = (rimHeight(this.x, this.z) - rimHeight(this.x, this.z + 14)) / 14;
    this.vy += (slope * flat + climb - this.vy) * Math.min(1, 3.4 * dt);
  }

  /** Off the groomed run the snow is thick and takes your speed. */
  private deep(speed: number): number {
    if (!this.grounded || this.surf > 0 || speed < 18) return 0;
    return this.offPiste() * DEEP_SNOW;
  }

  /** 0 on the corduroy, 1 a few metres out into the untracked stuff. */
  private offPiste(): number {
    // A hidden lane is groomed; the boulders in a kicker lane's mouth are not.
    if (inRockBand(this.x, this.distance)) return 1;
    if (onLane(this.x, this.distance)) return 0;
    const off = offGroomed(this.x, this.distance) - 1;
    return off > 0 ? Math.min(1, off / 4) : 0;
  }

  /** Sideways hold from how the weight is spread: one loaded edge bites, a wobble after losing balance does not. */
  private footing(): number {
    if (this.sled) return 1;
    if (this.wobble > 0) return 0.72;
    if (!this.oneSki) return 1;
    return this.snow === 'powder' ? ONE_POWDER : this.snow === 'ice' ? ONE_ICE : ONE_GRIP;
  }

  /**
   * Standing on one ski. The ski that stays down is the outside one of the turn, and the inside one comes up. It holds
   * for a few seconds; fast running, powder and a juddering edge use the balance up quicker. Run out and both feet come
   * down with a wobble. Two feet back on the snow, it comes back.
   */
  private balanceStep(dt: number, held: boolean, steer: number, speed: number, events: SkiEvent[]) {
    this.wobble = Math.max(0, this.wobble - dt);
    if (!held) this.spent = false;
    const can = this.grounded && !this.sled && !this.drifting && !this.braking && this.surf <= 0 && this.wobble <= 0;
    if (held && can && !this.spent && (this.oneSki || this.balance > 0.25)) {
      const turning = Math.abs(this.edgeAngle) > 0.08 ? Math.sign(this.edgeAngle) : Math.abs(steer) > 0.1 ? Math.sign(steer) : 0;
      this.lifted = turning || this.lifted || 1;
      this.oneSki = true;
      const strain = 1 + Math.max(0, speed - 20) / 50 + this.chatter * 1.5 + (this.snow === 'powder' ? 1.2 : 0);
      this.balance = Math.max(0, this.balance - (dt / ONE_HOLD) * strain);
      if (this.balance <= 0) {
        this.oneSki = false;
        this.spent = true;
        this.wobble = WOBBLE;
        events.push({ type: 'wobble' });
      }
      return;
    }
    // In the air the lifted ski stays up until the landing; the landing decides whether you stuck it.
    if (this.oneSki && !this.grounded && held) return;
    this.oneSki = false;
    this.lifted = 0;
    if (this.grounded) this.balance = Math.min(1, this.balance + dt * 0.5);
  }

  /**
   * Weight transfer. The skis roll from edge to edge at the speed knees can manage, and passing through flat they go
   * light for a moment: that is when a turn can be redirected, and when the old edge lets go.
   */
  private rollEdges(dt: number, steer: number) {
    const s = SNOW[this.snow];
    // The stick asks for a share of the hardest pull the legs can hold; the lean that pull needs follows from it, so
    // half a stick is half the turn, not a quarter of it. The pull builds evenly as the knees roll over.
    const want = steer * (this.tuck ? 0.6 : 1) * (this.drifting || this.braking ? 0.5 : 1);
    const before = this.edgeAsk;
    const letting = Math.abs(want) < Math.abs(before) || want * before < 0;
    const rate = EDGE_ROLL * s.roll * (letting ? EDGE_RELEASE : 1) * (this.sledge ? SLED_SHIFT : 1) * (this.oneSki ? ONE_ROLL : 1) * (this.wobble > 0 ? 0.6 : 1);
    this.edgeAsk += Math.max(-rate * dt, Math.min(rate * dt, want - before));
    this.edgeAngle = Math.sign(this.edgeAsk) * Math.atan(Math.abs(this.edgeAsk) * Math.tan(MAX_EDGE));
    // Crossed from one edge to the other with real weight on the old one: a moment of float.
    if (before * this.edgeAsk <= 0 && before !== 0) this.release = Math.max(this.release, Math.min(1, this.load * 0.6 + 0.4));
    this.release = Math.max(0, this.release - dt / UNWEIGHT);
  }


  /** How hard the mountain pulls. Long flights get heavy, so nobody can camp in the sky. */
  private gravityAt(air: number): number {
    if (this.hoverLeft > 0 || this.chute) return 0;
    // The boss jump is the one flight the air keeps holding you up for, all the way down.
    return GRAVITY * (air > HANG && !this.bossFlight ? Math.min(2.4, 1 + (air - HANG) * 0.8) : this.move ? FLOAT : 1);
  }

  private crest(x: number, z: number): number {
    return rimHeight(x, z) + CREST + Math.sin(z / 13) * 0.7 + Math.sin(x / 7 + z / 29) * 0.4;
  }

  /** What a point of rotation is worth right now, and what it is called. */
  get trick(): { name: string; points: number } {
    const flips = this.fullFlips;
    const parts: string[] = [];
    if (flips) parts.push(`${['', 'Double ', 'Triple '][flips - 1] ?? `${flips}x `}${this.airRotation > 0 ? 'Backflip' : 'Frontflip'}`);
    for (const m of this.moves) parts.push(m.name);
    if (this.move) parts.push(this.move.name);
    // Linking different tricks is worth more than any one of them.
    const variety = 1 + Math.max(0, this.moves.length - 1) * 0.5;
    const earned = this.moves.reduce((sum, m) => sum + m.points, this.move?.points ?? 0);
    return { name: parts.slice(-2).join(' + '), points: Math.round((flips * 300 + earned) * variety) };
  }

  /** How far the current trick has turned the rider (and the sledge alone), in radians. */
  get turn(): { spin: number; flip: number; roll: number; board: number } {
    const m = this.move;
    if (!m) return { spin: 0, flip: 0, roll: 0, board: 0 };
    // A body spins slowly stretched out and fast tucked in. Out of the takeoff, into the tuck, open up to land.
    const turned = spun(Math.min(1, this.moveAt / 0.94)) * Math.PI * 2;
    return { spin: (m.spin ?? 0) * turned * this.moveSide, flip: (m.flip ?? 0) * turned, roll: (m.roll ?? 0) * turned * this.moveSide, board: (m.board ?? 0) * turned * this.moveSide };
  }

  /** Copy a trick somebody else is doing, from what their game says. */
  follow(move: Move | null, left: boolean, dt: number) {
    if (move !== this.move) this.moveAt = 0;
    else if (move) this.moveAt = Math.min(1, this.moveAt + dt / move.time);
    this.move = move;
    this.moveSide = left ? 1 : -1;
  }

  /** Somebody online landed a boot on you. The shield takes it if it is up. */
  struck(side: number): SkiEvent[] {
    const events: SkiEvent[] = [];
    if (this.dead || this.cable) return events;
    this.vx += side * 10;
    if (!this.absorb(null, events)) events.push(this.kill('rock'));
    return events;
  }

  private clearMoves() {
    this.move = null;
    this.moveAt = this.noMove = 0;
    this.moves = [];
  }

  /** Seconds until the snow, if nothing changes. */
  private airLeft(): number {
    let { x, y, z, vy } = this;
    const dt = 0.06;
    for (let t = dt; t < 2.6; t += dt) {
      const air = this.airTime + t;
      vy -= (air > HANG ? this.gravityAt(air) : GRAVITY * 0.92) * dt;
      x += this.vx * dt;
      y += vy * dt;
      z += this.vz * dt;
      if (y <= groundUnder(x, z, y + 1)) return t;
    }
    return 2.6;
  }

  /** Radians turned over in this flight, either way. */
  get turnedOver(): number {
    return Math.abs(this.airRotation);
  }

  private get fullFlips(): number {
    return Math.floor((Math.abs(this.airRotation) + 1) / (Math.PI * 2));
  }

  /** How far the nose is from a perfect landing. Positive = too high. */
  landingError(): number {
    return wrapAngle(this.pitch - this.slopeAngle());
  }

  step(dt: number, input: SkiInput): SkiEvent[] {
    const events: SkiEvent[] = [];
    if (this.dead) return events;
    if (this.plunge && this.plunge.kind === 'lake' && !this.plunge.sled && !this.cable) {
      this.underStep(dt, input, events);
      return events;
    }
    if (!this.cable) input = this.diveStep(dt, input, events);
    const { steer } = input;
    // Off the ground the skis look after the landing. Holding a key can never tip you onto your face.
    const pitchIn = this.grounded ? input.pitch : course.flying ? 0 : (input.flip ?? 0);
    const before = this.distance;
    if (this.cable) {
      this.ride(dt, input, events);
      return events;
    }
    if (this.towed) {
      this.towStep(dt, input, events);
      return events;
    }

    const speed = this.speed || 0.001;
    const flatBefore = Math.hypot(this.vx, this.vz);
    // The mountain gets faster the deeper you go: less drag, higher top speed.
    const pace = 1 + Math.min(0.9, this.distance / 6000);
    this.breakLoose(dt, !!input.brake, steer, speed, events);
    this.balanceStep(dt, !!input.oneSki && !input.brake, steer, speed, events);
    // The same button held in a straight line is a brake.
    this.braking = !!input.brake && this.grounded && !this.drifting && Math.abs(steer) < 0.3;
    const bite = this.braking && speed > MIN_BRAKE_SPEED ? BRAKE : 0;
    if (this.braking) this.boost = 0;
    this.tuck = this.grounded && pitchIn < -0.35 && speed >= PUSH_LIMIT - 3 && !(((input.tempo ?? 0) > 0.66) && speed < HARD_PUSH) && !this.braking && this.pushPhase < 0;

    this.icy = this.grounded && onIce(this.x, before);
    const drag = (DRAG / pace) * (this.tuck ? 0.64 - 0.1 * (1 - Math.abs(steer)) : 1) * (this.heavy ? 0.86 : this.sled ? 0.9 * SLED_SNOW[this.icy ? 'ice' : this.snow].drag : 1) * (this.icy ? 0.7 : 1) * (1 - 0.85 * this.flingShare);
    const slow = (drag * speed * speed + (this.grounded && !this.icy ? FRICTION : 0) + this.deep(speed) + bite) * dt;
    this.scaleVelocity(Math.max(0, 1 - slow / speed));
    this.vy -= this.gravityAt(this.grounded ? 0 : this.airTime) * dt;
    // Skiers do not fly off every bump: the legs reach down and follow the hill. Ramps, lips and cliffs still throw you.
    if (this.grounded && this.surf <= 0 && this.y - this.floor(this.x, this.z) > 0.004 && !this.lipBehind()) this.vy -= STICK * dt;
    this.surfRest = Math.max(0, this.surfRest - dt);

    this.rageTime = Math.max(0, this.rageTime - dt);
    if (this.boost > 0 || this.rageTime > 0) {
      this.boost = Math.max(0, this.boost - dt);
      this.vx -= Math.sin(this.yaw) * BOOST * dt;
      this.vz -= Math.cos(this.yaw) * BOOST * dt;
    } else if (this.talon && this.grounded) {
      // The word is spelled: a low burn that never goes out.
      this.vx -= Math.sin(this.yaw) * BOOST * TALON_BURN * dt;
      this.vz -= Math.cos(this.yaw) * BOOST * TALON_BURN * dt;
    }

    this.pole(dt, speed, pitchIn, input.tempo ?? 0, events);
    this.edge(dt, steer, speed, events);

    this.rocketWait = Math.max(0, this.rocketWait - dt * (this.talon ? TALON_RECHARGE : 1));
    this.sinceNear += dt;
    if (this.sinceNear > NEAR_CHAIN) this.nearChain = 0;
    this.shieldWait = Math.max(0, this.shieldWait - dt);
    this.hoverStep(dt, !!input.brake, steer, events, input.pitch);
    this.overdrive = Math.max(0, this.overdrive - dt);
    this.grace = Math.max(0, this.grace - dt);
    const airborne = !this.grounded && (this.jumped || this.sinceGround > COYOTE);
    if (this.grounded) this.nudged = false;
    // A quick kick forward to get out of a bad spot: over a gap, past a rock, onto the landing. One a jump.
    if (input.nudge && airborne && !this.nudged && this.airTime > 0.08) {
      this.nudged = true;
      const flat = Math.hypot(this.vx, this.vz) || 1;
      const shove = 9;
      this.vx += (this.vx / flat) * shove;
      this.vz += (this.vz / flat) * shove;
      this.vy = Math.max(this.vy, this.vy * 0.5 + 2);
      events.push({ type: 'nudge' });
    }
    // Any time in the air, once it has recharged. The cooldown is the limit.
    if (input.jump && airborne && this.rocketWait <= 0 && this.clearance > 0.8) {
      // Second jump in the air: a rocket kick upward and onward.
      this.rocketWait = ROCKET_TIME;
      // Fired downhill it is mostly speed: less lift the more the hill falls away.
      this.vy = Math.max(this.vy, 0) + 4.5;
      this.surge(this.talon ? 19 : 15);
      events.push({ type: 'rocket' });
      input = { ...input, jump: false };
    }
    this.jumpBuffer = input.jump ? JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt);
    this.sinceGround = this.grounded ? 0 : this.sinceGround + dt;
    if (this.grounded) this.snowTime += dt;
    if (this.jumpBuffer > 0 && (this.grounded || (this.sinceGround < COYOTE && !this.jumped)) && (!this.grounded || this.snowTime >= REPOP)) {
      this.jumpBuffer = 0;
      // Timed off a lip, the pop adds to the launch, and how much depends on the speed you carried into it.
      // The sleigh is heavy, so every pop comes off a little lower.
      const lip = !this.grounded || this.lipBehind();
      this.vy += (lip ? JUMP * Math.min(1, 0.45 + (0.55 * this.speed) / POP_SPEED) : OLLIE) * (this.heavy ? 0.82 : 1);
      this.y += 0.2;
      this.leaveGround(events);
      this.jumped = true;
      this.hopRest = Math.min(1, this.snowTime / HOP_REST);
      events.push({ type: 'jump' });
    }

    if (this.grounded) {
      this.snow = this.icy ? 'ice' : this.offPiste() > 0.35 ? 'powder' : 'groomed';
      const snow = SNOW[this.snow];
      this.rollEdges(dt, steer);
      const flat = Math.hypot(this.vx, this.vz);
      const lean = Math.abs(this.edgeAngle);
      // Let go and the skis swing back down the run, following its bends rather than a compass.
      // On a hidden lane they follow the lane instead.
      const lane = onLane(this.x, before);
      const guide = (s: number) => (lane ? laneX(lane, s) : trackCenter(s));
      const run = Math.atan2(guide(before) - guide(before + 8), 8);
      let demand = 0;
      const runners = SLED_SNOW[this.snow];
      if (this.sledge && !this.drifting && !this.braking) {
        // Throw your weight and the runners flex into an arc: the pull grows with the lean, the arc can never be
        // tighter than the runners bend.
        const shift = this.lean;
        const pull = SLED_LEAN * Math.abs(shift) * Math.sqrt(runners.grip);
        const arc = Math.abs(shift) < 0.02 ? 0 : Math.min(pull / Math.max(5, flat), flat / (SLED_FLEX * runners.flex), 2.4);
        // Held hard over at sledging pace, the inside heel goes in. It swings the tail round, and you pay for it in speed.
        // A flick of the stick is all lean; it takes a moment of holding on before the heel digs.
        const dig = Math.abs(steer) > HEEL_AT && flat > 3 ? ((Math.sign(steer) * (Math.abs(steer) - HEEL_AT)) / (1 - HEEL_AT)) * Math.min(1, Math.max(0, (HEEL_UNTIL - flat) / 12)) : 0;
        this.heel += (dig - this.heel) * Math.min(1, (Math.abs(dig) > Math.abs(this.heel) ? 4.5 : 12) * dt);
        const heelTurn = this.heel * HEEL_TURN * runners.heel;
        this.yaw -= (Math.sign(shift) * arc + heelTurn) * dt;
        demand = flat * arc;
        if (this.heel) this.scaleVelocity(Math.max(0, 1 - (HEEL_DRAG * Math.abs(this.heel) * runners.heel * dt) / Math.max(6, flat)));
      } else if (this.drifting || this.braking || this.sled) {
        // Thrown sideways on purpose, or on a sledge: the old swivel. Turns tighten as the edges load up.
        // Locked in a tuck you go faster and turn wider.
        this.yaw -= steer * (this.tuck ? 0.78 : 1) * (this.heavy ? 0.8 : 1) * (this.drifting ? (this.sled ? 2.7 : 2.5) : this.braking ? 2.6 : (this.sled ? 1.75 : 1.95) + this.carve * 0.35) * dt;
      } else {
        // A carve: lean in and the snow pushes back with g x tan(lean). The faster you go, the longer the arc for the same
        // lean, and the sidecut sets the tightest arc the ski can bend into. That is why speed has to be bought back
        // before a hairpin, not wished away.
        // On one ski the whole body is over a single edge: it leans further and bends tighter.
        // Flung at 400 km/h the legs dig in like never before, or nobody could steer it.
        const pull = GRAVITY * Math.tan(lean) * (this.oneSki ? ONE_PULL : 1) * (1 + 1.4 * this.flingShare);
        const carving = lean < 0.03 ? 0 : Math.min(pull / Math.max(4, flat), flat / (SIDECUT * (this.oneSki ? 0.85 : 1) * Math.cos(lean)), this.oneSki ? 3 : 2.7);
        // A pivot: flat skis twisted under you. All there is at walking pace, and the trick for redirecting through the
        // light moment between turns. It always costs speed, because the skis are no longer pointing where you go.
        const slowShare = Math.max(0, Math.min(1, 1.25 - flat / 16));
        const pivoting = Math.abs(steer) * PIVOT * snow.pivot * Math.max(slowShare, this.release * 0.75);
        const way = carving >= pivoting ? Math.sign(this.edgeAngle) : Math.sign(steer);
        this.yaw -= way * Math.max(carving, pivoting) * dt;
        demand = flat * carving;
      }
      // At speed they will not take a hairpin for you.
      const lazy = Math.max(0.35, Math.min(1, 1.5 - speed / 60));
      this.yaw += (run - this.yaw) * (1 - Math.abs(steer)) * Math.min(1, (this.daring ? 1.1 : 3.4) * lazy * dt);
      const reach = this.drifting ? 1.05 : 0.85;
      this.yaw = Math.max(-1.42, run - reach, Math.min(1.42, run + reach, this.yaw));
      // Edges bite: swing the velocity toward where the skis point, as hard as the snow allows. A flat ski holds little
      // sideways; one on edge holds a lot. The moment the skis go light they let go a bit.
      const heading = Math.atan2(-this.vx, -this.vz);
      // Hands off, the legs quietly edge to follow the fall line, so the skis track instead of sliding on.
      if (!this.sledge || this.drifting || this.braking) this.heel *= Math.max(0, 1 - 10 * dt);
      const bite = this.drifting || this.braking || this.sled ? 1 : 0.55 + 0.45 * Math.min(1, Math.max(lean / 0.45, 1 - Math.abs(steer)));
      const grip = this.sledge && !this.drifting && !this.braking
        ? SLED_GRIP * runners.grip
        : (this.drifting ? GRIP_DRIFT : this.braking || this.sled ? GRIP : CARVE_GRIP) * snow.grip * bite * (1 - this.release * 0.3) * this.footing() * (1 + 1.4 * this.flingShare);
      const hold = (grip / Math.max(8, flat)) * dt;
      // A sledge follows its nose loosely, and on ice it hardly follows at all: the tail steps out and you ride it.
      const track = this.drifting ? (this.sled ? 3.4 : 4.6) : (this.heavy ? 6 : this.sled ? 7.5 / runners.slide + Math.abs(this.heel) * 2 : 28) + this.carve * 3;
      const loose = this.sledge ? (this.drifting && this.icy ? 0.45 : 1) : this.icy ? 0.3 : 1;
      const want = wrapAngle(this.yaw - heading) * Math.min(1, track * (this.drifting || this.sled ? loose : snow.track) * dt);
      const turned = heading + Math.max(-hold, Math.min(hold, want));
      // The skis point one way and you travel another: that angle is the skid, and the snow takes speed for it.
      const slip = Math.min(1.1, Math.abs(wrapAngle(this.yaw - turned)));
      this.skid = flat > 8 ? Math.min(1, Math.max(0, (slip - 0.1) / 0.5)) : 0;
      const scrub = this.braking ? 0 : SKID_SCRUB * Math.sin(Math.max(0, slip - 0.12)) * snow.scrub * (this.drifting ? 0.45 : 1) * (1 - this.release * 0.5) * Math.min(1, flat / 20);
      const keep = Math.max(0, 1 - (scrub * dt) / Math.max(5, flat));
      this.vx = -Math.sin(turned) * flat * keep;
      this.vz = -Math.cos(turned) * flat * keep;
      // What the legs feel: the sideways pull of the turn, and the judder when the edge is asked for more than it has.
      const felt = (Math.abs(wrapAngle(turned - heading)) / Math.max(dt, 1e-4)) * flat;
      this.load += (felt / GRAVITY - this.load) * Math.min(1, 10 * dt);
      const over = demand > 0 ? Math.max(0, demand / grip - 1) : 0;
      const judder = Math.min(1, over * 3 + (this.icy ? this.skid * 0.8 : 0)) * Math.min(1, flat / 18) * (this.oneSki ? 0.45 : 1);
      this.chatter += (judder - this.chatter) * Math.min(1, 12 * dt);
    } else {
      this.skid = 0;
      this.heel = 0;
      this.load = this.chatter = this.release = 0;
      // In the air the legs set the skis level, ready for either edge.
      this.edgeAsk *= Math.max(0, 1 - 6 * dt);
      this.edgeAngle = Math.sign(this.edgeAsk) * Math.atan(Math.abs(this.edgeAsk) * Math.tan(MAX_EDGE));
      this.vx += (steer * AIR_STEER - (this.vx - this.drift) * (1 - Math.abs(steer)) * 0.6) * dt;
      this.yaw -= steer * 0.35 * dt;
      let target = pitchIn * 6.4;
      if (Math.abs(pitchIn) < 0.12) {
        // No input: ease the tips toward the landing.
        const error = this.landingError();
        const over = Math.abs(error) - ASSIST_ANGLE;
        // It tidies up a small miss. Let go upside down and you are on your own. Rivals get full help.
        target = over > 0 && (!this.daring || Math.abs(error) < 0.95) ? -Math.sign(error) * Math.min(this.daring ? 1.5 : 3.2, over * 5) : 0;
      }
      this.pitchVel += (target - this.pitchVel) * Math.min(1, 8 * dt);
      this.pitch += this.pitchVel * dt;
      this.airRotation += this.pitchVel * dt;
      this.airTime += dt;
      this.trickStep(dt, input, events);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;

    // Too slow to hold a line up on a bank: slip back down to the run instead of hanging there.
    if (this.grounded && this.speed < 20 && this.surf <= 0 && !onLane(this.x, -this.z)) {
      const lane = inLane(this.x, -this.z, SECRET_WALL + 2);
      const side = this.x - (lane ? lane.x : trackCenter(-this.z));
      const over = Math.abs(side) - (lane ? SECRET_HALF * 0.5 : halfAt(-this.z) * 0.4);
      if (over > 0) {
        const slip = Math.min(1, over / 4);
        this.x -= Math.sign(side) * 8 * slip * dt;
        // And let the tips fall away down the hill, whatever the bank is doing.
        this.vx *= 1 - 2.5 * slip * dt;
        if (!this.braking) this.vz -= 22 * slip * dt;
      }
    }

    // Rope rails: the bridge holds on to you until you jump.
    const deck = this.grounded ? deckLine(-this.z) : null;
    if (deck && this.y > deck.y - 1.3 && deckAt(this.x - this.vx * dt, -this.z) !== null) {
      const edge = DECK_HALF - 0.6;
      const over = this.x - deck.x;
      if (Math.abs(over) > edge) {
        this.x = deck.x + Math.sign(over) * edge;
        if (this.vx * over > 0) this.vx *= 0.6;
      }
    }

    this.keepGoing(dt);
    if (this.heavy && this.grounded && this.surf <= 0) this.momentum(flatBefore);

    // The valley walls turn you back long before you leave the mountain.
    const mid = trackCenter(-this.z);
    const out = this.x - mid;
    const valley = Math.max(strayAt(-this.z, VALLEY), routeRoom(-this.z));
    if (Math.abs(out) > valley) {
      this.x = mid + Math.sign(out) * valley;
      if (this.vx * out > 0) this.vx *= -0.25;
    }

    const ground = this.floor(this.x, this.z);
    this.clearance = this.y - (this.surf > 0 ? ground : this.top(this.x, this.z));

    // Too far below the rim of a crevasse: you are not making it out.
    if (this.surf <= 0 && this.clearance < -3 && (crevasseNear(-this.z, 1) || laneHole(this.x, -this.z) > 0.3 || ravineHole(this.x, -this.z) > 0.3)) {
      events.push(this.kill('crevasse'));
      return events;
    }
    // Held up by jets or cloth, the count starts again.
    const held = this.grounded || this.chute || this.hoverLeft > 0;
    this.fallFrom = held ? this.clearance : Math.max(this.fallFrom, this.clearance);
    // Nobody skis a cliff face. The wind up there picks you off it.
    this.blown = this.grounded && this.daring && course.flying && this.slopeAngle() < -1.05 && this.surf <= 0 ? this.blown + dt : 0;
    if (this.blown > 0.12) {
      this.blown = 0;
      this.y += 1.2;
      this.vy = Math.max(this.vy, -8) + 7;
      this.vz -= 14;
      this.leaveGround(events);
      events.push({ type: 'gust' });
    } else if (this.y <= ground) this.contact(ground, events);
    else if (this.grounded && this.y - ground < 1.1 && this.surf <= 0 && !this.lipBehind()) {
      // Over a roll or off a banked wall the skis stay down and the hill keeps you. Only something built to throw you, throws you.
      this.contact(ground, events);
    } else if (this.grounded && this.y - ground > 0.15) {
      this.leaveGround(events);
      events.push({ type: 'takeoff' });
    }
    if (this.dead) return events;
    // However the last one came down, it is over once you are on the snow.
    if (this.grounded) this.bossFlight = null;
    else if (!this.bossFlight && this.surf <= 0) this.bossTakeoff(events);
    this.surfStep(dt, events);
    this.tunnelWalls();
    this.laneWalls();
    if (this.grounded) this.pitch = this.slopeAngle();
    else this.peak = Math.max(this.peak, this.clearance);
    // A sledge has no knees. Every roller and dip the hill throws at it comes straight up through the seat.
    const bend = this.grounded && dt > 0 ? Math.abs(wrapAngle(this.pitch - this.lastPitch)) / dt : 0;
    this.lastPitch = this.pitch;
    this.jolt = Math.max(this.jolt * Math.exp(-7 * dt), this.sledge ? Math.min(1, Math.max(0, bend - 0.7) / 2.6) * Math.min(1, this.speed / 24) : 0);
    this.clearance = Math.max(0, this.clearance);

    this.cableRest = Math.max(0, this.cableRest - dt);
    if (this.daring && !course.flying && !this.grounded && this.cableRest <= 0 && this.surf <= 0) this.board(events);

    // High air freezes the goggles; riding on the snow thaws them.
    if (this.clearance > FROST_HEIGHT) this.frost += (0.12 + (this.clearance - FROST_HEIGHT) * 0.035) * dt;
    else this.frost -= 0.4 * dt;
    this.frost = 0; // the ice on the lens looked like cobwebs

    // The avalanche rolls over everything it carries you past.
    if (this.surf <= 0) this.hitTest(events);
    this.gateTest(before, events);
    this.goldTest(before, events);
    this.padTest(events);
    this.curtainTest(before, events);
    this.ringTest(before, events);

    let cap = Math.min(94, MAX_SPEED + this.distance / 350) + (this.rageTime > 0 ? 12 : 0) + (this.overdrive > 0 ? OVERDRIVE : 0) + (this.heavy ? SLEIGH_TOP : 0) + (this.talon ? TALON_TOP : 0);
    const flung = this.flingShare;
    if (flung > 0) cap = Math.max(cap, this.flingTop * flung + cap * (1 - flung));
    // Extra speed bleeds off when the boost ends instead of hitting a wall.
    if (this.speed > cap) this.scaleVelocity(Math.max(cap / this.speed, 1 - 0.6 * dt));
    return events;
  }

  /**
   * Just left the boss kicker: the air holds you up, and a flight that would sail past the landing hill is brought down
   * onto it, so the fastest riders still land on the steep and nobody overshoots onto the flat.
   */
  private bossTakeoff(events: SkiEvent[]) {
    const s = this.distance;
    const boss = sectionAt('boss', s);
    if (!boss || s > boss.s + 10 || this.airTime > 0.5) return;
    this.bossFlight = boss;
    const flat = Math.hypot(this.vx, this.vz) || 1;
    const ux = this.vx / flat;
    const uz = this.vz / flat;
    const g = GRAVITY * (this.move ? FLOAT : 1);
    // Where the flight comes down as it is.
    const landsAt = (vy: number) => {
      for (let t = 0.05; t < 9; t += 0.05) {
        const d = flat * t;
        if (this.y + vy * t - (g * t * t) / 2 <= height(this.x + ux * d, this.z + uz * d)) return d;
      }
      return Infinity;
    };
    const far = boss.s + boss.len * 0.84 - s;
    if (landsAt(this.vy) > far) {
      const t = far / flat;
      const ground = height(this.x + ux * far, this.z + uz * far);
      this.vy = Math.max(-6, Math.min(this.vy, (ground - this.y) / t + (g * t) / 2));
    }
    events.push({ type: 'boss', phase: 'takeoff' });
  }

  /** Down off the boss jump in one piece. It pays like nothing else on the mountain. */
  private bossLand(events: SkiEvent[]) {
    const land = events.find((e) => e.type === 'land');
    const clean = !!land && land.type === 'land' && land.quality !== 'sloppy';
    const points = Math.round(1000 + (land && land.type === 'land' ? land.points : 0) * (clean ? 1 : 0.4));
    this.points += points;
    if (clean) {
      this.push(10);
      this.overdrive = Math.max(this.overdrive, 2);
    }
    events.push({ type: 'boss', phase: 'land', air: land && land.type === 'land' ? land.air : this.airTime, points, clean });
  }

  /** Caught by the eagle: up off the lip and carried along the run. */
  grab(speed: number) {
    if (this.dead || this.cable) return;
    if (this.grounded) this.leaveGround([]);
    this.grounded = false;
    this.jumped = true;
    this.y += 0.4;
    this.jumpBuffer = 0;
    this.clearMoves();
    this.towed = { lift: 3.5, speed: Math.max(speed, this.speed), time: 0 };
  }

  /** Open the hands. Whatever is under you now is where you come down. */
  letGo() {
    if (!this.towed) return;
    this.towed = null;
    this.vy = Math.min(this.vy, 0);
  }

  /** Hanging from the talons: the eagle sets the pace and the line, you lean a little to either side. */
  private towStep(dt: number, input: SkiInput, events: SkiEvent[]) {
    const t = this.towed!;
    const before = this.distance;
    t.time += dt;
    // It builds speed the whole way over: you come off the far side faster than you went in.
    t.speed += 7 * dt;
    this.grounded = false;
    this.sinceGround += dt;
    this.airTime += dt;
    const lean = (trackCenter(before + 8) - trackCenter(before - 8)) / 16;
    const len = Math.hypot(lean, 1);
    const k = Math.min(1, 3 * dt);
    this.vx += ((lean / len) * t.speed + input.steer * 8 - this.vx) * k;
    this.vz += ((-1 / len) * t.speed - this.vz) * k;
    // A strong climb off the lip, then a long slow sink as it tires.
    // It holds you a few metres over the line of the snow, as if the chasm were not there: up off the lip, then lower.
    const rim = rimHeight(this.x, this.z);
    const fall = ((rimHeight(this.x, this.z - 10) - rim) / 10) * t.speed;
    const over = t.time < 0.6 ? 4 + t.lift * t.time : Math.max(2.8, 6 - (t.time - 0.6) * 1.5);
    this.vy += (fall + (rim + over - this.y) * 2.2 - this.vy) * k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    const mid = trackCenter(-this.z);
    const room = halfAt(-this.z) + 4;
    if (Math.abs(this.x - mid) > room) {
      this.x = mid + Math.sign(this.x - mid) * room;
      this.vx *= 0.5;
    }
    const ground = height(this.x, this.z);
    if (this.y < ground + 2.5) {
      this.y = ground + 2.5;
      this.vy = Math.max(this.vy, 0);
    }
    this.clearance = this.y - ground;
    this.peak = Math.max(this.peak, this.clearance);
    this.yaw += (wrapAngle(Math.atan2(-this.vx, -this.vz) - this.yaw)) * k;
    // The skis hang ready for the landing.
    this.pitchVel = 0;
    this.pitch += (this.slopeAngle() - this.pitch) * k;
    this.goldTest(before, events);
  }

  /** In the air within reach of a cabin roof: you are on it. */
  private board(events: SkiEvent[]) {
    const line = cableNear(this.distance);
    if (!line || this.distance > line.to - 45) return;
    const roof = roofAt(line, this.distance);
    const off = this.x - roof.x;
    const up = this.y - roof.y;
    if (Math.abs(off) > 3 || up < -1.6 || up > 1.6) return;
    this.cable = { line, off, time: 0 };
    this.clearMoves();
    this.airTime = this.airRotation = this.pitchVel = this.hoverLeft = this.carve = this.frost = 0;
    this.combo = Math.min(5, this.combo + 1);
    events.push({ type: 'board' });
  }

  /** Surfing a cable car. It only gets faster. Lean with the swing, and jump whenever you like. */
  private ride(dt: number, input: SkiInput, events: SkiEvent[]) {
    const c = this.cable!;
    const before = this.distance;
    const speed = Math.max(30, this.speed) + (CABLE_SPEED - this.speed) * Math.min(1, 0.9 * dt);
    c.time += dt;
    c.off += (input.steer * 0.5 - c.line.side * 0.8 - c.off) * Math.min(1, 6 * dt);
    const here = roofAt(c.line, before);
    const next = roofAt(c.line, before + 1);
    const len = Math.hypot(next.x - here.x, next.y - here.y, 1);
    const s = before + (speed / len) * dt;
    const roof = roofAt(c.line, s);
    this.vx = ((next.x - here.x) / len) * speed;
    this.vy = ((next.y - here.y) / len) * speed;
    this.vz = -speed / len;
    this.x = roof.x + c.off;
    this.z = -s;
    // Pulled up onto the roof over the first moments, not teleported.
    this.y += (roof.y - this.y) * (c.time > 0.3 ? 1 : Math.min(1, 14 * dt));
    this.yaw += (Math.atan2(-this.vx, -this.vz) - this.yaw) * Math.min(1, 8 * dt);
    this.pitch += (Math.atan2(this.vy, speed) * 0.6 - this.pitch) * Math.min(1, 8 * dt);
    this.clearance = Math.max(0, this.y - surfaceHeight(this.x, this.z));
    this.grounded = this.tuck = this.braking = this.drifting = false;
    this.pushPhase = -1;
    this.points += 120 * this.combo * dt;
    this.addRage(0.07 * dt);
    this.shieldWait = Math.max(0, this.shieldWait - dt);
    this.hoverWait = Math.max(0, this.hoverWait - dt);
    this.rocketWait = Math.max(0, this.rocketWait - dt * (this.talon ? TALON_RECHARGE : 1));
    const flung = s >= c.line.to - 4;
    if (!flung && !(input.jump && c.time > 0.25)) return;
    this.cable = null;
    this.cableRest = 1.5;
    this.leaveGround(events);
    this.jumped = true;
    this.sinceGround = 1;
    this.vy += flung ? 9 : 11;
    this.push(flung ? 10 : 6);
    this.boost = Math.max(this.boost, 1);
    this.overdrive = Math.max(this.overdrive, flung ? 2 : 1.2);
    events.push({ type: 'unboard', flung });
  }

  /** Just come off something meant to send you flying: a ramp, a peak, the end of a bridge, a cliff. */
  private lipBehind(): boolean {
    const s = -this.z;
    const back = Math.max(1.5, -this.vz * 0.03);
    return rampHeight(this.x - this.vx * 0.03, this.z + back) > 0.6 || (deckAt(this.x, s - back) !== null && deckAt(this.x, s) === null) || sectionAt('leap', s, 5, 0) !== null || dropLip(s) || offLedge(this.x, s);
  }

  /** Wedged on a bank with nowhere to go: the hill takes you by the skis and leads you back onto the run. */
  private keepGoing(dt: number) {
    const s = -this.z;
    if (s > this.reached + 4 || s < this.reached - 30) {
      this.reached = s;
      this.stalled = 0;
    } else this.stalled += dt;
    if (!this.grounded || this.stalled < 1.3) return;
    const ahead = s + 12;
    const lane = onLane(this.x, s);
    // Stuck in a secret lane's mouth with the ice still whole: back out onto the run, not into the pane again.
    const secret = secretAt(ahead);
    const dx = (lane ? laneX(lane, ahead) : secret && ahead < curtainS(secret.plan) + 4 ? trackCenter(ahead) : laneCenter(this.x, ahead)) - this.x;
    const len = Math.hypot(dx, 12);
    this.vx = (dx / len) * 15;
    this.vz = (-12 / len) * 15;
    this.yaw = Math.atan2(-this.vx, -this.vz);
  }

  /** Hold it through a turn: the tails break loose and the edges load. Let go and they fire you out. */
  private breakLoose(dt: number, held: boolean, steer: number, speed: number, events: SkiEvent[]) {
    // Straighten up for a moment and the slide is over, even with the button down. Then it brakes.
    this.sinceTurn = Math.abs(steer) > 0.2 ? 0 : this.sinceTurn + dt;
    const going = held && this.grounded && speed > 14 && (this.drifting ? this.sinceTurn < 0.3 : Math.abs(steer) > 0.3);
    if (going) {
      this.drifting = true;
      this.charge = Math.min(1, this.charge + (dt / DRIFT_TIME) * (0.5 + Math.abs(steer) * 0.5));
      this.scaleVelocity(Math.max(0, 1 - (1.6 * dt) / speed));
      return;
    }
    if (!this.drifting) return;
    this.drifting = false;
    const power = this.charge;
    this.charge = 0;
    if (power < DRIFT_MIN) return;
    this.push(3 + 11 * power);
    this.boost = Math.max(this.boost, 0.4 + 1.3 * power);
    this.overdrive = Math.max(this.overdrive, 0.8 + 1.7 * power);
    this.points += Math.round(80 * power * this.combo);
    this.addRage(0.06 * power);
    events.push({ type: 'drift', power });
  }

  private edge(dt: number, steer: number, speed: number, events: SkiEvent[]) {
    this.sinceCarve += dt;
    if (this.sinceCarve > 1.6) this.carveChain = 0;
    if (!this.grounded || this.braking || this.drifting || speed < 12) {
      this.carve = Math.max(0, this.carve - dt * 2);
      return;
    }
    // The edge, not the stick: the ski loads while it is really laid over, and fires as it rolls off.
    const side = Math.sign(this.edgeAngle);
    const laid = Math.tan(Math.abs(this.edgeAngle)) / Math.tan(MAX_EDGE);
    if (laid > 0.55 && (this.carve === 0 || side === this.carveSide)) {
      this.carveSide = side;
      // Only a clean edge loads up, and a turn pressed hard loads faster. Skid through it and there is nothing to spring out of.
      const pressed = 0.75 + 0.35 * Math.min(1, this.load / 2);
      this.carve = Math.min(1, this.carve + (dt / CARVE_TIME) * laid * pressed * (1 - this.skid * 0.9));
      return;
    }
    // Eased off or rolled onto the other edge: the skis spring straight and fire you forward. Straight across to the
    // other edge is the ski's own rebound, and worth a little more than just standing up.
    if (this.carve > CARVE_MIN) {
      this.carveChain = Math.min(5, this.carveChain + 1);
      const across = steer * this.carveSide < -0.3 ? 1.15 : 1;
      const power = this.carve * (1 + this.carveChain * 0.12) * across;
      this.push(5.5 * power);
      this.boost = Math.max(this.boost, 0.35 * power);
      this.points += Math.round(30 * power * this.combo);
      this.addRage(0.03 * power);
      this.sinceCarve = 0;
      events.push({ type: 'carve', power: this.carve, chain: this.carveChain });
    }
    this.carve = 0;
  }

  /** Double-poling: thrust comes in strokes, not as a constant push. */
  private pole(dt: number, speed: number, pitchIn: number, tempo: number, events: SkiEvent[]) {
    if (this.heavy) {
      // Nobody poles a sleigh. The reindeer lean into the harness until it is rolling, then let the hill take it.
      this.pushPhase = -1;
      if (this.grounded && !this.braking && speed < HAUL_UNTIL) this.push(HAUL * (1 - speed / HAUL_UNTIL) * dt);
      return;
    }
    // Working the key faster means quicker, stronger strokes that still bite at higher speed.
    const limit = PUSH_LIMIT + tempo * 24;
    // Held down, he pushes up to speed and then tucks. Tapped fast, he keeps digging in for a good while longer.
    const most = tempo > 0.66 ? HARD_PUSH : PUSH_LIMIT + 3;
    const wants = this.grounded && !this.braking && (speed < AUTO_PUSH || (pitchIn < -0.35 && speed < Math.min(limit, most)));
    if (!wants && this.pushPhase < 0) return;
    const last = this.pushPhase;
    this.pushPhase = Math.max(0, this.pushPhase) + PUSH_RATE * (1 + tempo * 1.9) * dt;
    if (last < 0.3 && this.pushPhase >= 0.3 && this.grounded) events.push({ type: 'push' });
    if (this.pushPhase > 0.3 && this.pushPhase < 0.62 && this.grounded) {
      this.push(PUSH_POWER * (1 + tempo * 0.9) * Math.max(0.2, 1 - speed / (40 + tempo * 25)) * dt);
    }
    // Always finish the stroke, then stop if it is no longer needed.
    if (this.pushPhase >= 1) this.pushPhase = wants ? 0 : -1;
    if (!this.grounded) this.pushPhase = -1;
  }

  private leaveGround(_events: SkiEvent[]) {
    this.grounded = false;
    this.takeoff = this.distance;
    this.drift = this.vx;
    this.hopRest = 1;
    this.airTime = this.peak = this.airRotation = this.pitchVel = 0;
    this.clearMoves();
  }

  private trickStep(dt: number, input: SkiInput, events: SkiEvent[]) {
    if (this.move) {
      this.moveAt += dt / this.move.time;
      if (this.moveAt >= 1) this.endMove(events);
      return;
    }
    this.noMove = Math.max(0, this.noMove - dt);
    if (this.chute || this.hoverLeft > 0) return;
    if (!input.trick || this.airTime < 0.12 || this.noMove > 0) return;
    const way = input.trick;
    const move = pickMove(this.sled, way, this.airLeft(), this.moves.map((m) => m.name), input.greedy);
    if (!move) {
      // Too close to the snow for anything. Look again shortly, not every step.
      this.noMove = 0.1;
      return;
    }
    this.move = move;
    this.moveAt = 0;
    // Positive spin is to the left.
    this.moveSide = way === 'left' ? 1 : way === 'right' ? -1 : input.steer < 0 ? 1 : -1;
    events.push({ type: 'trick', name: move.name, done: false, count: this.moves.length });
  }

  private endMove(events: SkiEvent[]) {
    const move = this.move!;
    const again = this.moves.some((m) => m.name === move.name);
    this.moves.push({ name: move.name, points: move.points * (again ? 0.5 : 1) });
    this.move = null;
    this.moveAt = 0;
    this.noMove = 0.06;
    events.push({ type: 'trick', name: move.name, done: true, count: this.moves.length });
  }

  private surfStep(dt: number, events: SkiEvent[]) {
    if (this.surf <= 0) return;
    if (tunnelAt(-this.z, 30)) {
      // The wave breaks on the mouth of the cave and drops you back on the snow inside.
      this.surf = 0;
      this.surfRest = 5;
      this.vy = Math.min(this.vy, 0);
      this.leaveGround(events);
      events.push({ type: 'surfEnd', points: Math.round(this.surfPoints) });
      return;
    }
    this.surf -= dt;
    const points = 320 * this.combo * dt;
    this.points += points;
    this.surfPoints += points;
    this.addRage(0.09 * dt);
    const cruise = 50;
    if (this.speed < cruise) this.push(30 * dt);
    if (this.surf <= 0) {
      // Launched off the front as the wave breaks.
      this.surf = 0;
      this.crestReady = false;
      this.surfRest = 5;
      this.vy += 9;
      this.push(14);
      this.boost = Math.max(this.boost, 1.2);
      this.leaveGround(events);
      events.push({ type: 'surfEnd', points: Math.round(this.surfPoints) });
    }
  }

  /** Down in a hidden lane's ice tube or cliff gully, its walls hold you like a tunnel's. */
  private laneWalls() {
    const s = -this.z;
    const r = routeAt(s);
    if (!r) return;
    const cave = r.kind === 'cave' && s > r.curtain && s < r.caveEnd;
    const gully = r.kind === 'cliff' && s > r.ledge + 3 && s < r.exit - 8;
    if (!cave && !gully) return;
    const mid = laneX(r, s);
    const off = this.x - mid;
    if (Math.abs(off) > LANE + 3) return;
    const floor = rimHeight(mid, this.z);
    // Flying over a gully you are free; down in it, the rock is solid.
    if (gully && this.y > floor + r.deep * 0.6) return;
    const limit = LANE - 0.8;
    if (Math.abs(off) > limit) {
      this.x = mid + Math.sign(off) * limit;
      if (this.vx * off > 0) this.vx *= -0.2;
    }
    if (cave) {
      const roof = floor + CAVE_ROOF - 1.8;
      if (this.y > roof) {
        this.y = roof;
        this.vy = Math.min(this.vy, 0);
      }
    }
  }

  /** Ice walls and roof: you scrape along them rather than leaving the cave. */
  private tunnelWalls() {
    const s = -this.z;
    if (!tunnelAt(s)) return;
    const mid = trackCenter(s);
    const limit = TUNNEL_HALF - 2.5;
    if (Math.abs(this.x - mid) > limit) {
      this.x = mid + Math.sign(this.x - mid) * limit;
      this.vx *= 0.3;
    }
    const roof = rimHeight(this.x, this.z) + TUNNEL_ROOF - 3;
    if (this.y > roof) {
      this.y = roof;
      this.vy = Math.min(this.vy, 0);
    }
  }

  private contact(ground: number, events: SkiEvent[]) {
    const e = 0.4;
    // Difference backwards along the run so a ramp lip never reads as a cliff.
    const onCrest = this.rideable && ground > height(this.x, this.z) + 0.5;
    const f = onCrest || this.surf > 0 ? (x: number, z: number) => this.crest(x, z) : this.top;
    const here = f(this.x, this.z);
    const gx = (f(this.x + e, this.z) - f(this.x - e, this.z)) / (2 * e);
    const gz = (f(this.x, this.z + e) - here) / e;
    const len = Math.hypot(gx, 1, gz);
    const nx = -gx / len;
    const ny = 1 / len;
    const nz = -gz / len;

    const before = this.speed;
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;
    if (vn < 0) {
      this.vx -= nx * vn;
      this.vy -= ny * vn;
      this.vz -= nz * vn;
      // Riding over curved snow should not bleed speed.
      if (this.grounded && -vn < before * 0.3) this.scaleVelocity(before / (this.speed || 1));
    }
    this.y = ground;
    this.clearance = 0;

    if (!this.grounded) {
      const error = Math.abs(this.landingError());
      const air = this.airTime;
      const impact = Math.max(0, -vn);
      this.chute = false;
      // Over the edge the ground is out of bounds, until the parachute brings you in.
      const edge = course.flying ? (course.sections[0]?.s ?? 0) + 25 : Infinity;
      if (this.daring && this.distance > edge && course.length - this.distance > 150) {
        this.grounded = true;
        events.push(this.kill('fall'));
        return;
      }
      this.grounded = true;
      this.jumped = false;
      this.snowTime = 0;
      if (onCrest && this.surf <= 0) {
        this.surf = SURF_TIME;
        this.surfPoints = 0;
        events.push({ type: 'surf' });
      }
      if (this.saving >= 0 && this.saveLand(air, events)) return;
      if (this.diveIntoLake(impact, events)) return;
      if (this.thrownAgo >= 0) {
        // Back on the sledge you threw: not a jump, nothing lost.
        events.push({ type: 'touch', impact: Math.min(impact, 4) });
        return;
      }
      // Over a crevasse and down just past the far lip: that was close.
      const hole = air > 0.3 ? crevasseNear(this.distance - 5, 5) : null;
      if (hole && this.takeoff < hole.start && this.distance > hole.end && this.distance - hole.end < 5 && this.speed > 15) this.nearMiss('edge', events);
      // A bad landing costs speed. Only a trick you never finished puts you on your back.
      const boss = this.bossFlight;
      if (air > RATED_AIR) this.land(error, air, impact, events);
      else if (this.move && this.moveAt < 0.6 && this.rageTime <= 0) events.push(this.kill('landing'));
      else if (air > 0.2) events.push({ type: 'touch', impact });
      this.bossFlight = null;
      // Rolling over the lip is not a jump.
      if (boss && !this.dead && air > RATED_AIR) this.bossLand(events);
    }
  }

  /** Let the shield take a hit. Returns false if it is down. */
  private absorb(obstacle: Obstacle | null, events: SkiEvent[]): boolean {
    if (this.grace > 0) return true;
    if (this.fling > 0) {
      // Clipping something at 400 km/h ends the fling, not the run.
      this.fling = 0;
      this.grace = STUMBLE_GRACE;
      this.combo = 1;
      this.scaleVelocity(0.55);
      events.push({ type: 'flingEnd', hit: true }, { type: 'stumble', obstacle });
      return true;
    }
    if (this.shieldWait > 0) return false;
    this.shieldWait = SHIELD_TIME;
    this.grace = STUMBLE_GRACE;
    this.combo = 1;
    this.scaleVelocity(this.sled ? 0.8 : 0.68);
    events.push({ type: 'stumble', obstacle });
    return true;
  }

  private land(error: number, air: number, impact: number, events: SkiEvent[]) {
    // All but finished counts. Anything less lands in a heap.
    if (this.move && this.moveAt > 0.78) this.endMove(events);
    const messy = this.move !== null;
    // Still upside down when the snow arrives: that is a fall. Nearly round is only ugly.
    if (((messy && this.moveAt < 0.6) || (this.daring && error > 1.15)) && this.rageTime <= 0) {
      this.combo = 1;
      events.push(this.kill('landing'));
      return;
    }
    const count = this.moves.length;
    const before = this.speed;
    // Stomped on one ski it has to be dead on, or the other foot comes down to catch you.
    const fine = this.oneSki ? 0.6 : 1;
    const quality: Quality = messy || error >= CLEAN_ANGLE * fine ? 'sloppy' : error < PERFECT_ANGLE * fine ? 'perfect' : 'clean';
    if (this.oneSki && quality === 'sloppy') {
      this.oneSki = false;
      this.lifted = 0;
      this.wobble = WOBBLE;
    }
    const flips = this.fullFlips;
    const trick = this.trick;
    const tier = Math.min(3, (air > 3 ? 3 : air > 2.2 ? 2 : air > 1.5 ? 1 : 0) + flips + (trick.points > 350 ? 1 : 0));

    let points = 0;
    // Real legs: a big drop onto flat snow is soaked up, and the speed goes with it. Landing on a downslope keeps it.
    const flatness = Math.max(0, 1 - Math.abs(this.slopeAngle()) / 0.45);
    const soak = this.bossFlight ? 0 : Math.min(0.14, Math.max(0, impact - SOFT_IMPACT) * HARD_LANDING * flatness);
    if (soak > 0) this.scaleVelocity(1 - soak);
    if (quality === 'sloppy') {
      this.combo = 1;
      this.scaleVelocity(0.82);
    } else {
      // Perfect is the reward. Clean only means you stayed up.
      const mult = quality === 'perfect' ? 1.4 : 0.55;
      // A hop straight out of the last landing earns little: speed comes from riding the line, not pogoing down it.
      const earned = 0.3 + 0.7 * this.hopRest;
      // Time in the air pays more the longer it lasts.
      points = Math.round((air * air * 90 + Math.min(40, this.peak) * 8 + trick.points) * (quality === 'perfect' ? 1.5 : 1) * this.combo * earned);
      if (earned > 0.6) this.combo = Math.min(9, this.combo + 1);
      this.push((1 + tier * 0.7 + Math.min(3, air) * 0.5 + Math.min(4.5, count * 1.5)) * mult * earned);
      // Tricks pay in speed, so they are worth doing in a race.
      if (count) this.overdrive = Math.max(this.overdrive, (0.5 + count * 0.35) * earned);
      this.boost = Math.max(this.boost, (0.4 + tier * 0.25) * mult * earned);
      this.frost = Math.max(0, this.frost - (quality === 'perfect' ? 0.45 : 0.2));
      this.addRage((0.1 + tier * 0.06 + trick.points * 0.0004) * mult);
      if (trick.name && points > this.bestTrickPoints) {
        this.bestTrick = trick.name;
        this.bestTrickPoints = points;
      }
    }
    this.points += points;
    events.push({ type: 'land', quality, tier, air, peak: this.peak, flips, points, impact, trick: trick.name, gain: Math.max(0, this.speed - before) });
    this.clearMoves();
  }

  /** The sleigh's weight: whatever the snow did to its speed this step, only part of it sticks. */
  private momentum(flatBefore: number) {
    const flat = Math.hypot(this.vx, this.vz);
    if (flat < 0.5 || flatBefore < 0.5) return;
    const change = flat - flatBefore;
    const want = flatBefore + change * (change > 0 ? SLEIGH_GAIN : SLEIGH_LOSS);
    const k = want / flat;
    this.vx *= k;
    this.vz *= k;
  }

  private scaleVelocity(k: number) {
    this.vx *= k;
    this.vy *= k;
    this.vz *= k;
  }

  private hitTest(events: SkiEvent[]) {
    const chunk = Math.floor(-this.z / CHUNK_LEN);
    for (let c = chunk - 1; c <= chunk + 1 && !this.dead; c++) {
      for (const o of obstaclesIn(c)) if (this.testObstacle(o, events)) return;
    }
    for (const o of SkiPhysics.hazards) if (this.testObstacle(o, events)) return;
  }

  /** Returns true if it ended the run. */
  private testObstacle(o: Obstacle, events: SkiEvent[]): boolean {
    const dz = o.z - this.z;
    if (Math.abs(dz) > 5 || this.passed.has(o.id)) return false;
    const dx = this.x - o.x;
    const gap = Math.abs(dx);
    // Logs lie along the snow, so measure from the snow under the skier.
    const top = o.type === 'log' ? this.y - this.clearance + o.h : o.y + o.h;
    const low = this.y < top;
    const hit = o.type === 'log' ? Math.abs(dz) < 0.75 && gap < o.r : Math.hypot(dx, dz) < o.r + 0.3;

    if (low && hit) {
      this.passed.add(o.id);
      if (this.rageTime <= 0) {
        if (this.absorb(o, events)) return false;
        events.push(this.kill(o.type, o));
        return true;
      }
      const points = 120 * this.combo;
      this.points += points;
      events.push({ type: 'smash', obstacle: o, points });
      return false;
    }
    if (dz > 0.8) {
      this.passed.add(o.id);
      if (gap < o.r + 7) events.push({ type: 'pass', dx });
      // Skimming past something solid, or clearing it by a whisker.
      const beside = low && o.type !== 'log' && gap < o.r + 2;
      const over = !low && gap < o.r + 0.4 && this.y < top + 1.6;
      if ((beside || over) && this.speed > 18) this.nearMiss(over ? 'over' : 'skim', events);
    }
    return false;
  }

  /** Skimming something solid at speed: points, adrenaline, and a top-up of the rocket. */
  private nearMiss(kind: 'skim' | 'over' | 'edge', events: SkiEvent[]) {
    this.nearChain = this.sinceNear < NEAR_CHAIN ? this.nearChain + 1 : 1;
    this.sinceNear = 0;
    const chain = Math.min(5, this.nearChain);
    const points = (kind === 'edge' ? 150 : 50) * this.combo * chain;
    this.points += points;
    this.addRage(0.1 + 0.03 * chain);
    this.rocketWait = Math.max(0, this.rocketWait - NEAR_REFILL * (1 + 0.5 * (chain - 1)) * (kind === 'edge' ? 2 : 1));
    this.boost = Math.max(this.boost, 0.35 + 0.15 * chain);
    events.push({ type: 'close', points, chain, kind });
  }

  private goldTest(before: number, events: SkiEvent[]) {
    for (let i = goldIndex(before); i <= goldIndex(this.distance) + 1; i++) {
      const g = goldAt(i);
      if (!g || before >= g.s || this.distance < g.s) continue;
      if (Math.abs(this.x - g.x) < 2.1 && Math.abs(this.y + 0.9 - g.y) < 2.6) {
        this.goldChain++;
        this.goldMissed = 0;
        this.points += 10 * Math.min(10, this.goldChain);
        this.push(GOLD_PUSH);
        this.addRage(0.016);
        events.push({ type: 'gold', id: g.id, chain: this.goldChain });
      } else if (++this.goldMissed > 1) this.goldChain = 0;
    }
  }

  /** Into a secret lane's cracked-ice pane: fast enough and it shatters, too slow and it throws you back out. */
  private curtainTest(before: number, events: SkiEvent[]) {
    const lane = secretAt(this.distance);
    if (!lane) return;
    const s = curtainS(lane.plan);
    if (before >= s || this.distance < s || Math.abs(this.x - lane.x) > SECRET_HALF + 0.6 || this.y > laneFloor(lane) + 3.6) return;
    if (this.ramming) {
      // Skis shoved out in front, or the sledge thrown ahead: through, and nothing lost.
      events.push({ type: 'curtain', s: lane.plan.start, broke: true });
      events.push(...this.ramThrough());
      return;
    }
    if (this.speed >= CURTAIN_SPEED || this.rageTime > 0) {
      this.scaleVelocity(0.96);
      events.push({ type: 'curtain', s: lane.plan.start, broke: true });
      return;
    }
    // Bounced off: most of the speed gone, and steered back out toward the run.
    this.scaleVelocity(0.3);
    this.z = -(s - 0.6);
    this.vz = Math.abs(this.vz) * -0.6;
    this.vx = (trackCenter(s) - this.x > 0 ? 1 : -1) * 7;
    this.yaw = Math.atan2(-this.vx, -this.vz);
    events.push({ type: 'curtain', s: lane.plan.start, broke: false });
  }

  /** Over a streak of boost snow, skis on it: a shove and a few seconds of extra top speed. Each streak pays once. */
  private padTest(events: SkiEvent[]) {
    if (!this.grounded || this.surf > 0) return;
    for (const pad of padsNear(this.distance)) {
      if (this.padsTaken.has(pad.id) || !onPad(pad, this.x, this.distance)) continue;
      this.padsTaken.add(pad.id);
      const power = pad.power ?? 1;
      this.push(PAD_KICK * power);
      this.boost = Math.max(this.boost, PAD_BOOST * power);
      this.overdrive = Math.max(this.overdrive, PAD_OVERDRIVE * power);
      events.push({ type: 'padBoost', x: pad.x, s: pad.s, power });
    }
  }

  /** Through a hoop: a shove, more fuel, and the next one worth more. */
  private ringTest(before: number, events: SkiEvent[]) {
    if (this.grounded || !this.daring) return;
    for (const x of sectionsBetween(before - 400, this.distance + 1)) {
      if (x.type !== 'leap') continue;
      for (const r of ringsOf(x)) {
        if (before >= r.s || this.distance < r.s) continue;
        this.ringsPassed++;
        if (Math.hypot(this.x - r.x, this.y + 1 - r.y) > RING + 1.5) {
          this.rings = 0;
          continue;
        }
        this.rings++;
        this.ringsTaken++;
        this.points += 150 * this.rings * this.combo;
        this.push(9);
        this.overdrive = Math.max(this.overdrive, 1.6);
        if (this.hoverLeft > 0) this.hoverLeft = Math.min(HOVER_LAST, this.hoverLeft + 1);
        this.addRage(0.1);
        events.push({ type: 'ring', count: this.rings });
      }
    }
  }

  private gateTest(before: number, events: SkiEvent[]) {
    for (const id of featuresNear(this.distance)) {
      for (const g of gatesOf(id)) {
        if (before >= g.s || this.distance < g.s) continue;
        if (Math.abs(this.x - g.x) < GATE_HALF && this.clearance < 5) {
          this.gateChain++;
          const points = 40 * this.gateChain * this.combo;
          this.points += points;
          this.boost = Math.max(this.boost, 0.55);
          this.addRage(0.07);
          events.push({ type: 'gate', points, chain: this.gateChain });
        } else this.gateChain = 0;
      }
    }
  }

  // --- Nosedive save and ice dive ------------------------------------------------------------------------------------

  /** 0..1 of the fling still pushing the top speed up: flat out at first, then easing back to normal. */
  get flingShare(): number {
    if (this.fling <= 0) return 0;
    const u = Math.min(1, this.fling / (FLING_TIME - FLING_HOLD));
    return u * u * (3 - 2 * u);
  }

  /** Pulling out of a nosedive, waiting for the snow. */
  get pulling(): boolean {
    return this.saving >= 0;
  }

  /** The dive key is down and there is the speed to put the skis (or the sledge) through cracked ice. */
  get ramming(): boolean {
    return this.diveHeld && this.speed >= RAM_SPEED && this.diveRest <= 0 && !this.plunge;
  }

  /** On a frozen lake, far enough from the shore for there to be water under the ice. */
  private onLake(x: number, s: number): boolean {
    return lakeAt(s) > 0.25 && Math.abs(x - trackCenter(s)) < lakeShore(s) - 1.2;
  }

  private cueShown = false;
  private savingDepth = 0;

  private clearDive() {
    this.saveCue = this.saveRest = this.savingFor = this.savingDepth = 0;
    this.saving = this.savedAgo = this.boostedAgo = this.thrownAgo = this.springLake = -1;
    this.fling = this.flingTop = this.diveRest = this.spring = this.pitchWas = 0;
    this.plunge = null;
    this.diveHeld = this.diveWas = this.cueShown = false;
    this.boostedLakes.clear();
  }

  /** Runs every step before the rest: the save window, the boost-up, a stomp into lake ice and the timers. */
  private diveStep(dt: number, input: SkiInput, events: SkiEvent[]): SkiInput {
    const able = this.daring && !this.heavy && !course.flying;
    const held = !!input.dive && able;
    const pressed = held && !this.diveWas;
    this.diveWas = !!input.dive;
    this.diveHeld = held;
    const pulled = able && input.pitch > 0.5 && this.pitchWas <= 0.5;
    this.pitchWas = input.pitch;
    this.saveRest = Math.max(0, this.saveRest - dt);
    this.diveRest = Math.max(0, this.diveRest - dt);
    if (this.savedAgo >= 0) this.savedAgo += dt;
    if (this.boostedAgo >= 0) this.boostedAgo += dt;
    if (this.fling > 0) {
      this.fling = Math.max(0, this.fling - dt);
      if (this.fling === 0) events.push({ type: 'flingEnd', hit: false });
    }
    if (this.plunge) {
      this.plunge.t += dt;
      if (this.plunge.t >= this.plunge.len && (this.grounded || this.plunge.t > 1.4)) this.plunge = null;
    }
    if (this.thrownAgo >= 0) {
      this.thrownAgo += dt;
      if ((this.grounded && this.thrownAgo > 0.15) || this.thrownAgo > 1.6) this.thrownAgo = -1;
    }

    // Hit jump as the ice gives and you spring back up out of it.
    if (this.spring > 0) {
      this.spring = Math.max(0, this.spring - dt);
      if (input.jump) {
        input = { ...input, jump: false };
        this.boostUp(events);
      }
    }

    // Holding the key on lake ice at speed: stamp the skis through it, or throw the sledge.
    if (pressed && this.grounded && !this.plunge && this.diveRest <= 0 && this.speed >= RAM_SPEED && this.onLake(this.x, this.distance)) {
      this.startLakeDive(events);
      return input;
    }

    if (this.grounded) this.cueShown = false;
    this.saveCue = 0;
    if (this.saving >= 0) {
      // Pulling out of it: the nose comes up to meet the snow, and the stick is ignored until it does.
      this.savingFor += dt;
      this.pitch += (this.slopeAngle() - this.pitch) * Math.min(1, 16 * dt);
      this.pitchVel = 0;
      if (this.savingFor > 0.9) this.saving = -1;
      return { ...input, pitch: 0, flip: 0 };
    }
    if (!able || this.grounded || this.move || this.chute || this.hoverLeft > 0 || this.surf > 0) return input;
    const fall = -this.vy;
    if (this.landingError() > -NOSEDIVE || fall < 6 || this.airTime < SAVE_AIR || this.fallFrom < SAVE_DROP) return input;
    const tti = this.clearance / fall;
    if (tti > SAVE_WINDOW) return input;
    // 0 as the window opens, 1 at the snow. The last third is perfect.
    const timing = 1 - tti / SAVE_WINDOW;
    this.saveCue = Math.max(0.05, timing);
    if (!this.cueShown) {
      this.cueShown = true;
      events.push({ type: 'saveWindow' });
    }
    // Over lake ice with the key down, the key means dive, and the landing decides.
    const lake = this.onLake(this.x, this.distance);
    if ((pressed && !lake) || pulled) {
      this.saving = Math.min(1, timing / 0.67);
      this.savingFor = 0;
      this.savingDepth = Math.min(1, Math.max(0, (this.fallFrom - SAVE_DROP) / 14));
      this.saveCue = 0;
      return { ...input, pitch: 0, flip: 0 };
    }
    return input;
  }

  /** A saved nosedive meets the snow: on your feet, and flung down the hill. */
  private saveLand(_air: number, events: SkiEvent[]): boolean {
    const timing = this.saving;
    this.saving = -1;
    this.pitch = this.slopeAngle();
    this.clearMoves();
    this.savedAgo = 0;
    this.combo = Math.min(9, this.combo + 1);
    this.points += Math.round((400 + 600 * timing) * this.combo);
    let burst = 0;
    if (this.saveRest <= 0) {
      burst = FLING_MIN + (FLING_MAX - FLING_MIN) * Math.min(1, 0.6 * timing + 0.4 * this.savingDepth);
      // Straight down the line you are facing, along the snow.
      const c = Math.cos(this.pitch);
      this.vx = -Math.sin(this.yaw) * c * burst;
      this.vy = Math.sin(this.pitch) * burst;
      this.vz = -Math.cos(this.yaw) * c * burst;
      this.fling = FLING_TIME;
      this.flingTop = burst;
      this.saveRest = SAVE_REST;
      this.addRage(0.25);
    }
    events.push({ type: 'save', timing, burst, perfect: timing >= 0.999 });
    return true;
  }

  /** Landing on lake ice with the key down: through it. */
  private diveIntoLake(impact: number, events: SkiEvent[]): boolean {
    if (!this.diveHeld || this.diveRest > 0 || this.plunge || (impact < 3 && this.airTime < 0.4)) return false;
    if (!this.onLake(this.x, this.distance)) return false;
    this.startLakeDive(events);
    return true;
  }

  private startLakeDive(events: SkiEvent[]) {
    this.diveRest = DIVE_REST;
    this.springLake = sectionAt('lake', this.distance)?.s ?? -1;
    if (this.sled) {
      this.startThrow('lake', events);
      return;
    }
    this.clearMoves();
    this.plunge = { kind: 'lake', t: 0, len: UNDER_TIME, boosted: false, sled: false, lake: this.springLake };
    this.grounded = false;
    this.spring = 0;
    events.push({ type: 'iceDive', kind: 'lake', sled: false, x: this.x, y: this.y, z: this.z });
  }

  /** Through a cracked-ice pane with the key down. Public so the endless run's caves can call it too. */
  ramThrough(): SkiEvent[] {
    const events: SkiEvent[] = [];
    this.diveRest = DIVE_REST;
    this.springLake = -1;
    if (this.sled) this.startThrow('curtain', events);
    else {
      this.plunge = { kind: 'curtain', t: 0, len: 0.45, boosted: false, sled: false, lake: -1 };
      this.spring = SPRING_TIME;
      events.push({ type: 'iceDive', kind: 'curtain', sled: false, x: this.x, y: this.y, z: this.z });
    }
    return events;
  }

  /** The sledge goes on ahead and breaks the ice; the rider hops after it and lands back on, at full speed. */
  private startThrow(kind: DiveKind, events: SkiEvent[]) {
    this.thrownAgo = 0;
    this.plunge = { kind, t: 0, len: 0.5, boosted: false, sled: true, lake: this.springLake };
    if (this.grounded) this.y += 0.2;
    this.leaveGround(events);
    this.jumped = true;
    this.vy = Math.max(this.vy, 0) + THROW_HOP;
    this.spring = SPRING_TIME + 0.5;
    events.push({ type: 'iceDive', kind, sled: true, x: this.x, y: this.y, z: this.z });
  }

  /** Jump as the ice gives: up and out with a shove, once per lake. */
  private boostUp(events: SkiEvent[]) {
    this.spring = 0;
    this.boostedAgo = 0;
    if (this.grounded) {
      this.y += 0.2;
      this.leaveGround(events);
      this.jumped = true;
    }
    this.vy = Math.max(this.vy + BOOST_UP - POP_OUT, BOOST_UP * 0.9);
    if (this.springLake < 0 || !this.boostedLakes.has(this.springLake)) {
      if (this.springLake >= 0) this.boostedLakes.add(this.springLake);
      this.push(DIVE_PUSH);
      this.overdrive = Math.max(this.overdrive, 1.5);
      this.addRage(0.15);
    }
    events.push({ type: 'diveBoost' });
  }

  /** Under the lake ice: carried on by the speed you went in with, down and back up again. */
  private underStep(dt: number, input: SkiInput, events: SkiEvent[]) {
    const p = this.plunge!;
    p.t += dt;
    if (input.jump && p.t > 0.12) p.boosted = true;
    this.diveWas = !!input.dive;
    const flat = Math.max(12, Math.hypot(this.vx, this.vz));
    this.yaw -= input.steer * 0.9 * dt;
    const keep = flat * (1 - 0.05 * dt);
    this.vx = -Math.sin(this.yaw) * keep;
    this.vz = -Math.cos(this.yaw) * keep;
    this.vy = 0;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const u = Math.min(1, p.t / p.len);
    this.y = this.floor(this.x, this.z) - UNDER_DEPTH * Math.sin(Math.PI * u);
    // Nose down going in, nose up coming out.
    this.pitch = this.slopeAngle() - 0.55 + 1.05 * u;
    this.grounded = false;
    this.clearance = 0;
    this.fling = Math.max(0, this.fling - dt);
    if (u >= 1 || !this.onLake(this.x + this.vx * 0.15, this.distance + flat * 0.15)) this.surface(events);
  }

  private surface(events: SkiEvent[]) {
    const p = this.plunge!;
    this.plunge = null;
    this.y = this.floor(this.x, this.z) + 0.1;
    this.leaveGround(events);
    this.jumped = true;
    this.vy = POP_OUT;
    this.pitch = this.slopeAngle() + 0.25;
    this.spring = SPRING_TIME * 0.6;
    events.push({ type: 'diveOut', boosted: p.boosted, x: this.x, y: this.y, z: this.z });
    if (p.boosted) this.boostUp(events);
  }
}
