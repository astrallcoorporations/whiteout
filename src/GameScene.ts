import * as THREE from 'three';
import './atmosphere';
import { keyFor, keyName, readKeys, type Keys } from './keys';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { KeyStick } from './steer';
import { Avalanche } from './Avalanche';
import { AvalancheView } from './AvalancheView';
import { Afterburner, Shockwave, Debris, DiamondDust, GroundRush, Powder, SkiTrail, Snowfall } from './Effects';
import { Chatter, voiceOf, type ChatterLevel, type Moment } from './banter';
import { Friends } from './Friends';
import { Jobs } from './jobs';
import { Daily } from './daily';
import { Online, type OnlineStart } from './Online';
import { GameEventEmitter, type Callout, type Finisher, type GameState, type Mode, type RaceResult, type RacerInfo, type RunResult, type Tick } from './GameEvents';
import { PadInput, type PadAction } from './Gamepad';
import { buzz } from './haptics';
import { GoldView } from './GoldView';
import { Beacon } from './Beacon';
import { Eagle } from './Eagle';
import { EagleChase } from './EagleChase';
import { PeakView } from './PeakView';
import { LineView } from './LineView';
import { OUTFITS, packLook, unpackLook, type Outfit, type Ride } from './models';
import { buildPodium, SPOTS, STAGE } from './podium';
import { Post } from './Post';
import { Pace } from './alpine/perf';
import { GhostRecorder, ghostAt, loadGhost, saveGhost, type GhostRun } from './ghost';
import type { RiderStyle } from './RiderAnim';
import { HEX_BY, PACE_SCALE, fastestFair, hasHexGhost, hexGhost, isRecording, medalOf, medalTimes, recordHex, tierFor } from './medals';
import { challengeTrack, myName, shareChallenge, type Challenge, type ShareResult } from './challenge';
import { rankRun, timeToScore } from './ranking';
import { keep as store, recall } from './store';
import { RIVALS, Rival } from './Rival';
import { SkiAudio, type Song } from './SkiAudio';
import { MAX_EDGE, RAGE_TIME, SHIELD_TIME, ROCKET_TIME, HOVER_TIME, HOVER_LAST, SURF_TIME, SkiPhysics, type CrashReason, type SkiEvent, type SkiInput } from './SkiPhysics';
import { Skier, type Act } from './Skier';
import { SUN_DIR, World } from './World';
import { REWINDS, REWIND_FINE, REWIND_SHOW, Tape, thaw, type Snap } from './Rewind';
import { drive } from './bot';
import { ROUTE_INFO, RouteRun, type RouteEvent } from './RouteRun';
import { TalonRun, type TalonEvent } from './TalonRun';
import { laneX } from './shortcuts';
import { IceHoles } from './world/iceHoles';
import { NO_DIVE, type DiveMoves } from './diveAnim';
import {
  TUNNEL_ROOF,
  PEAK_RUN,
  nextRamp,
  course,
  isRace,
  peakNear,
  risen,
  setCourse,
  featureType,
  featuresNear,
  gatesOf,
  getCrevasse,
  getRamp,
  height,
  logRows,
  rimHeight,
  surfaceHeight,
  cableOf,
  deckAt,
  groundUnder,
  ringsOf,
  trackCenter,
  tunnelAt,
  tunnelOf,
  zoneAt,
  inLane,
  sectionAt,
  curtainS,
  CURTAIN_SPEED,
  type Obstacle,
  bendSpeed,
} from './terrain';
import type { TrickWay } from './tricks';
import { note, reached } from './stats';
import { TODAY, TRACKS, clock, courseById, nextTrack, paceDistance, trackById, mercy, sleighOpen, unlocked, visit, type Career, type Track } from './tracks';
import { ZONES, zoneOf } from './zones';

const STEP = 1 / 120;
const TIERS = ['Nice air', 'Huge air', 'Insane air', 'Absolute zero'];
const TONES = ['nice', 'huge', 'insane', 'zero'] as const;
const SLOPPY = ['Sloppy', 'Ugly landing', 'Barely', 'Nearly ate it'];
const WIPEOUTS = ['Wipeout', 'Face plant', 'Yard sale', 'Eat snow'];
/** Home first, by the clock. Then whoever is still out there, and last whoever left. */
const byFinish = (a: Finisher, b: Finisher): number => {
  const rank = (f: Finisher) => (f.out === 'left' ? 2 : f.out ? 1 : 0);
  return rank(a) - rank(b) || a.time - b.time;
};
const any = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const FRAME_TARGET = 13.4; // milliseconds, a little under what 70 frames a second allows
const DRAG_RANGE = 62; // px of drag for full input
const FOCUS_TIME = 2.5; // real seconds in a full focus bar
const FOCUS_REFILL = 9;
const FOCUS_SPEED = 0.45;
const PEAK_WARNING = 190; // metres before the mountain breaks through
const styleOf = (name: string): RiderStyle => (name === 'Moose' ? 'moose' : name === 'Yuki' ? 'yuki' : name === 'Bjorn' ? 'bjorn' : null);
const KNOCK_COST = 1.6; // race seconds a rival loses to a hit
const HIT_POINTS = 300;
const CRASH_TIME = 4.6;
const FALL_TIME = 2.5; // seconds a fall costs in a race, on top of the lost speed
const COUNTDOWN = 3;
const INTRO = 4.2;
const PASS_POINTS = 150;
const SWING_WAIT = 4.5; // seconds between a rival's attacks
const SHOVE_TIME = 0.42;
const SWING_REST = SWING_WAIT - SHOVE_TIME;
const TAP = 0.2; // seconds: let go sooner and it is a kick, hold longer and it is a grab
const GRAB_REACH = 5.5; // metres to the side
const PULL_TIME = 0.6; // seconds of hauling before they come off
const PULL_POINTS = 500;
const FAR_AHEAD = 60; // metres the eagle carries you clear of the avalanche
const CINE_POINTS = 300; // tricks worth a camera of their own: every flip and better
const CINE_WAIT = 4; // seconds between them
const PULL_COST = 5; // race seconds lost to a ride with the eagle
const SHOVE_WAIT = 0.62;
const SHOVE_REACH = 3.2; // metres to the side
/** In the air. Holding jump picks for you. */
const TRICK_KEYS: Record<string, TrickWay> = { KeyQ: 'left', KeyE: 'right', KeyG: 'grab', KeyX: 'special' };
const PLAYER: Outfit = OUTFITS[0]!;
const ACTS: Act[] = ['victory', 'cheer', 'clap', 'defeat'];
const REASONS: Record<CrashReason, string> = {
  landing: 'Bad landing',
  tree: 'Hit a tree',
  rock: 'Hit a rock',
  log: 'Tripped on a log',
  crevasse: 'Fell in a crevasse',
  avalanche: 'Buried by the avalanche',
  fall: 'Fell off the mountain',
  eagle: 'Taken by the eagle',
};

/** Shadow maps can kill the WebGL context in Android WebViews, so those devices get painted shadows. */
const SHADOW_MAPS = !/Android/i.test(navigator.userAgent);

export type Button = 'jump' | 'brake' | 'focus' | 'rage' | 'hit' | 'look' | 'one' | 'dive' | 'rewind' | 'nudge';

/** Spelled one letter at a time with big tricks. The whole word is rocket boost for the rest of the run. */
export const TALON = 'TALON';
/** How big a landed trick has to be to light the next letter. */
const LETTER_TIER = 2;

/** How much diamond dust hangs in the air of each world: clear daylight, aurora night, golden dusk. */
const DUST = [1, 0.7, 0.9];

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function blobShadow(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  soft.addColorStop(0, 'rgba(30,52,110,1)');
  soft.addColorStop(1, 'rgba(30,52,110,0)');
  g.fillStyle = soft;
  g.fillRect(0, 0, 64, 64);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1.5),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
  );
  mesh.renderOrder = 2;
  return mesh;
}

export class GameScene {
  readonly events = new GameEventEmitter();
  /** Automated playtests only. */
  autopilot = false;

  private state: GameState = 'loading';
  private best = 0;
  private skier = new SkiPhysics();
  private slide = new Avalanche();
  private rivals = RIVALS.map((spec, i) => new Rival(spec, i));
  private audio = new SkiAudio();

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1600);
  private fog = new THREE.Fog(0xffffff, 90, 460);
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  private post!: Post;
  private world!: World;
  private slideView!: AvalancheView;
  private powder!: Powder;
  private dust: DiamondDust | null = null;
  /** 1 deep in a tunnel, where there is no sunlit air. */
  private airDark = 0;
  private snowfall = new Snowfall();
  private groundRush = new GroundRush();
  /** Smoothed change of speed, m/s². The camera is shoved back when you surge and drawn in when you scrub. */
  private accel = 0;
  private lastSpeed = 0;
  /** Sideways g being felt, eased: the camera rolls harder into a loaded carve. */
  private gLoad = 0;
  private debris = new Debris();
  /** Secret lanes found this run, by where they start. Each says so once. */
  private lanesFound = new Set<number>();
  private gold = new GoldView();
  private peakView = new PeakView();
  private shock = new Shockwave();
  /** Holes punched through lake ice by dives, and when the last one came back up out of the water. */
  private holes = new IceHoles();
  private outAt = -9;
  private burner = new Afterburner();
  /** Widens the view on a hit of speed and springs back. Degrees. */
  private punch = 0;
  /** Real seconds of slow motion left after a big hit. */
  private relish = 0;
  /** Your best run on this track, skiing it again beside you. */
  private ghost: GhostRun | null = null;
  private ghostModel = new Skier(PLAYER, false);
  private ghostLook: THREE.MeshBasicMaterial | null = null;
  private metGhost = false;
  private recorder = new GhostRecorder();
  /** A friend's run from a challenge link. Their ghost races you on their track until you pick another. */
  private challenge: Challenge | null = null;
  /** Your last finished race, ready to send to friends as a challenge. */
  private lastRun: GhostRun | null = null;
  /** Racing the Hex record run's ghost instead of your own, on tracks where you have gold. */
  private racingHex = false;
  private hexRun: GhostRun | null = null;
  private driftTier = 0;
  private slideLead = (off: number) => this.slide.leadAt(off);
  /** Seconds spent fighting inside the snow. Long enough and it has you. */
  private buried = 0;
  /** 0..1: how far the camera itself is under the snow. */
  private smothered = 0;
  private chest = new THREE.Vector3();
  private feet = new THREE.Vector3();
  private pad = new PadInput();
  /** Slow motion in the bank, 0..1. */
  private focus = 1;
  private focusing = false;
  private eagle = new Eagle();
  /** Eagle chase: when it strikes and whether it got you. */
  private hunt = new EagleChase();
  private podium = buildPodium();
  private line = new LineView();
  /** Furthest point reached, and how long since it moved on. Nobody stays stuck. */
  private headway = { best: 0, since: 0 };
  private gazePitch = 0;
  private gazeYaw = 0;
  /** The finishing order on the podium (0 is the player), once there is one. */
  private ceremony: { order: number[]; base: THREE.Vector3; time: number; cheers: number } | null = null;
  private outfit: Outfit = PLAYER;
  private ease = 1;
  private song: Song | null = null;
  private buzzed = false;
  /** The hidden lanes on this endless run. */
  private routes = new RouteRun();
  /** The eagle at the chasms: called down, grabbed, carried, dropped. */
  private talons = new TalonRun();
  /** Camera and clock through the boss jump: seconds left of the swing, out of how many, and which side it goes. */
  private bossCam = { left: 0, length: 1, side: 1 };
  /** 0..1: how far the camera has dropped under the eagle while it carries you. */
  private towView = 0;
  private arch = new THREE.Vector3();
  /** The kick button is down: which side, for how long, who it has hold of and for how long. */
  private grip = { side: 0, held: 0, target: -1, pull: 0 };
  /** A trick asked for by its own key, and how much longer to keep trying to throw it. */
  private asked: { way: TrickWay; left: number } | null = null;
  /** The big-trick camera: real seconds left of it, its length, and the side it swings round. */
  private cine = { left: 0, length: 1, side: 1, wait: 0 };
  /** 0..1: pulled in tight behind a rider locked in a tuck. */
  private locked = 0;
  private focusShown = 0;
  /** Times the look-back lesson is still worth showing. */
  private lookLessons = 2;
  /** A kick: which way, how long ago, and whether it connected. */
  private shove = { side: 0, t: 9, landed: false };
  /** Lessons still to come. The first goes on screen once its moment arrives. */
  private hints: NonNullable<Tick['hint']>[] = [];
  private hint: Tick['hint'] = null;
  private hintFor = 0;
  private airHold = 0;
  private career: Career = { results: {} };
  private countdown = 0;
  /** Seconds left of the camera move over the start grid. */
  private intro = 0;
  /** Seconds since crossing the line, or below 0 while still racing. */
  private sinceFinish = -1;
  private finishTimes: (number | null)[] = [];
  private models = [new Skier(PLAYER), ...RIVALS.map((r) => new Skier(r.outfit))];
  /** The medal you crossed the line with, for the celebration: 0 none .. 4 Hex. */
  private cheerTier = 0;
  private trails = this.models.map(() => new SkiTrail());
  private blobs = SHADOW_MAPS ? [] : this.models.map(() => blobShadow());
  private runTime = 0;
  private contextLost = false;

  private clock = new THREE.Clock();
  private frameId = 0;
  private resizeObserver: ResizeObserver;
  private baseFov = 60;
  /** Times the graphics chip and trades sharpness for speed, the same one the open mountain uses. */
  private pace!: Pace;
  /** Light graphics. Everyone starts here; machines that can do more are upgraded on the title screen. */
  private lite = true;
  private framesToTest = 25;

  private accumulator = 0;
  private time = 0;
  private hitStop = 0;
  private cinematic = 0;
  private shake = 0;
  private flash = 0;
  private dip = 0;
  private dipVel = 0;
  private roll = 0;
  private viewPitch = 0;
  private crashTimer = 0;
  /** The last few seconds, kept for a rewind. */
  private tape = new Tape();
  /** Running the tape back on screen: the road back, newest first, and how far along it. */
  private rewinding: { path: Snap[]; to: Snap; at: number; t: number } | null = null;
  /** Rewinds left on the endless run. Races do not count them: the clock keeps running. */
  private rewindsLeft = REWINDS;
  /** Obstacles knocked to pieces this run, so a rewind can stand them back up. */
  private shattered = new Set<string>();
  /** Letters of T-A-L-O-N lit this run. */
  private letters = 0;
  /** The last near miss, for the pop-up. */
  private near = { text: '', id: 0, until: 0 };
  private crashReason: CrashReason = 'landing';
  private crashFrom = new THREE.Vector3();
  private thrown = 0;
  private steer = 0;
  /** The sledge's last jolt, to hear each new one once. */
  private jolted = 0;
  private firstPerson = false;
  /** 0..1: how far the first-person view has handed itself to the body's own spin. */
  private spinView = 0;
  private shakeScale = 1;
  /** 0..1: how deep into top speed you are. Past ~150 km/h the mountain starts fighting back. */
  private hyper = 0;
  private graphics = 0;
  /** 0..1.4: how hard a boost is throwing you back right now. */
  private beacon = new Beacon();
  private golden = 0;
  /** Which rival you are watching, or null when you are racing yourself. */
  private watching: number | null = null;
  private watchRest_ = 0;
  private flipReady = false;
  private ride: Ride = 'skis';
  private thrust = 0;
  /** 0..1: up in the air on wings or a parachute. */
  private aloft = 0;
  /** 0..1: on the wings, seen from over the shoulder. */
  private soar = 0;
  private onDeck = false;
  /** Runs down from 1 between heartbeats. */
  private pulse = 1;
  /** 0..1: the lift in your stomach as the ground falls away. */
  private float = 0;
  /** -1..1: the camera stepping out to one side on a cable car. */
  private aside = 0;
  /** 0..1: how long you have been sitting in somebody's slipstream. */
  private draft = 0;
  private chaseYaw = 0;
  private chasePitch = -0.3;
  private zone = 0;
  private lookAt = new THREE.Vector3();
  private sunOnScreen = new THREE.Vector3();

  private keys = new Set<string>();
  private keyStick = new KeyStick();
  /** Seconds the pull key goes on being a flip key after a landing. */
  private flipping = 0;
  private buttons = new Set<Button>();
  /** The air boost was asked for since the last step. */
  private nudgeQueued = false;
  private jumpQueued = false;
  private pointer: { id: number; x: number; y: number; at: number; moved: boolean } | null = null;
  private drag = new THREE.Vector2();
  private mouseBrake = false;
  /** Set while in a lobby or a race with other people. */
  private online: Online | null = null;
  /** Where the mouse has turned your head in first person, -1..1 each way. You ski where you look. */
  private glance = new THREE.Vector2();
  /** Rises with every push of the key (and slowly while held), fades when you stop. */
  private tempo = 0;

  /** Built asleep, it draws nothing until `setActive(true)`. */
  constructor(private container: HTMLDivElement, private mode: Mode, awake = true) {
    this.active = awake;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // Asking after errors makes the page wait for every shader in turn.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.watchPace();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.renderer.shadowMap.enabled = SHADOW_MAPS;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    this.scene.fog = this.fog;
    this.sun.castShadow = SHADOW_MAPS;
    const cam = this.sun.shadow.camera;
    cam.near = 1;
    cam.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.08;
    this.scene.add(this.camera, this.hemi, this.sun, this.sun.target, this.snowfall.mesh, this.groundRush.mesh, this.debris.mesh, this.gold.group, this.peakView.group, this.shock.group, this.burner.group, this.eagle.group, this.hunt.marker, this.podium, this.line.mesh, this.beacon.group);
    this.scene.add(this.holes.group);
    this.podium.visible = false;
    this.models.forEach((m, i) => this.scene.add(m.group, this.trails[i]!.mesh));
    // Each rival moves their own way: Moose all elbows, Yuki cool and still, Bjorn yelling with no brakes.
    this.models.slice(1).forEach((m, i) => (m.style = styleOf(RIVALS[i]!.name)));
    this.ghostModel.group.visible = false;
    this.scene.add(this.ghostModel.group);
    void this.ghostModel.haunt().then((look) => (this.ghostLook = look));
    if (this.blobs.length) this.scene.add(...this.blobs);
    this.rivals.forEach((r, i) => {
      r.reset();
      this.models[i + 1]!.setRide(r.spec.ride);
    });
    this.eagle.onGrab = (at) => {
      this.audio.screech();
      this.debris.burst(at, new THREE.Vector3(0, 3, 0), [0x5a3b22, 0x8a5a2b, 0xf4f0e6], 12);
      this.powder.burst(at, 26, 9, 0.8);
    };
    this.eagle.onStrike = (at) => this.strikeAt(at);
    this.buildQuality();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    container.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    document.addEventListener('pointerlockchange', this.onLockChange);
    container.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseInput);
    window.addEventListener('pointerdown', this.firstGesture);
    window.addEventListener('keydown', this.firstGesture);
    document.addEventListener('visibilitychange', this.onVisibility);
    RundotGameAPI.lifecycles.onPause(() => this.sleep());
    RundotGameAPI.lifecycles.onResume(() => this.wake());
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    void this.loadBest();
    void this.loadCareer();
    // Let React subscribe before the first state event.
    queueMicrotask(() => this.setState('ready'));
    this.clock.start();
    if (awake) this.frame();
    else this.sleep();
  }

  /** Browsers keep sound off until a click or key. The first one starts the menu music. */
  private firstGesture = () => {
    if (!this.active) return;
    this.audio.unlock();
    window.removeEventListener('pointerdown', this.firstGesture);
    window.removeEventListener('keydown', this.firstGesture);
  };

  /** Resolves when there is something worth showing. */
  get loaded(): Promise<unknown> {
    return Promise.all(this.models.map((m) => m.seen));
  }

  private onVisibility = () => {
    if (!this.active) return;
    if (document.hidden) this.sleep();
    else this.wake();
  };

  /** Off while the mountain is on screen: no drawing, no keys, no sound. */
  private active = true;
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    cancelAnimationFrame(this.frameId);
    if (!on) return this.sleep();
    this.wake();
    this.resize();
    this.frameId = requestAnimationFrame(this.frame);
  }

  private warming = false;
  private warmed = new Set<string>();
  /**
   * While the menus are up: get the slow parts of the first race out of the way, one at a time. It stops as soon as
   * `idle` says no, because a run on the mountain needs the whole machine, and carries on from there next time.
   */
  async warm(idle: () => boolean): Promise<void> {
    if (this.warming) return;
    this.warming = true;
    const go = () => !this.active && !this.contextLost && idle();
    const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      while (go() && this.post.paint(6)) await rest(24);
      const things: [string, THREE.Object3D][] = [];
      this.scene.traverse((o) => {
        const { material, geometry } = o as THREE.Mesh;
        if (!material || !geometry) return;
        const made = (Array.isArray(material) ? material : [material]).map((m) => m.uuid).join();
        things.push([[made, o.type, (o as THREE.InstancedMesh).isInstancedMesh, o.receiveShadow, Object.keys(geometry.attributes)].join(), o]);
      });
      for (const [key, thing] of things) {
        if (this.warmed.has(key)) continue;
        if (!go()) return;
        this.warmed.add(key);
        await this.post.compile(thing);
        await rest(16);
      }
    } catch {
      /* the race compiles whatever is missing when it starts */
    } finally {
      this.warming = false;
    }
  }

  /** The last picture stays up while the graphics card gets ready. */
  private held = false;
  /** Which version of the graphics has been made ready. */
  private readied: 'lite' | 'full' | null = null;

  /**
   * Behind the dark, before the first race: have the graphics card make everything it is going to need. Otherwise each
   * thing is made the moment it first shows up, and the game stands still for it. A `strong` one gets the full graphics.
   * `go` starts the run first, because half of a course is only put on the snow then. It holds still until all is ready.
   */
  async prepare(strong: boolean, go?: () => void): Promise<void> {
    if (strong && this.lite && !this.graphics && this.mode === 'laptop') {
      this.lite = false;
      this.buildQuality();
    }
    if (this.worldDue) this.buildWorld();
    go?.();
    const now = this.lite ? 'lite' : 'full';
    if (this.readied === now || this.contextLost) return;
    this.readied = now;
    this.held = true;
    const samples = this.world.samples();
    this.scene.add(samples);
    try {
      this.advance(0);
      this.onePass();
      await Promise.race([this.post.compile(this.scene), new Promise((r) => setTimeout(r, 9000))]);
      this.drawAll();
      // It has to hold the full graphics with room to spare. If not, back to the light ones while it is still dark.
      if (!this.lite && !this.graphics && this.timeFrames(5) > 7) {
        this.lite = true;
        this.buildQuality();
        this.scene.add(samples);
        this.readied = 'lite';
        await Promise.race([this.post.compile(this.scene), new Promise((r) => setTimeout(r, 9000))]);
        this.drawAll();
      }
    } catch (err) {
      console.warn('Not everything is ready', err);
    } finally {
      this.scene.remove(samples);
      (samples.children[0] as THREE.Mesh).geometry.dispose();
      this.held = false;
      this.pace.settle();
    }
  }

  /** Drawing both sides of something see-through takes two passes, and each has its material made anew. Flat things need one. */
  private onePass() {
    this.scene.traverse((o) => {
      const { material } = o as THREE.Mesh;
      for (const m of material ? [material].flat() : []) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
    });
  }

  /** One picture with everything in it, hidden things too: shadows and the lens have parts that only drawing makes. */
  private drawAll() {
    const undo: (() => void)[] = [];
    const visit = (o: THREE.Object3D, shown: boolean) => {
      const lit = shown && o.visible;
      if ((o as THREE.Light).isLight) {
        // One light more or less and every material would have to be made again.
        if (!lit && o.visible) {
          o.visible = false;
          undo.push(() => (o.visible = true));
        }
      } else {
        const { visible, frustumCulled } = o;
        if (!visible || frustumCulled) undo.push(() => Object.assign(o, { visible, frustumCulled }));
        o.visible = true;
        o.frustumCulled = false;
      }
      for (const c of o.children) visit(c, lit);
    };
    visit(this.scene, true);
    try {
      this.renderNow();
    } finally {
      for (const back of undo) back();
    }
  }

  /** The app went to the background: stop the run and the sound. */
  private sleep() {
    this.releaseInput();
    this.audio.suspend();
    this.pause();
  }

  /** Back in view. The run stays paused until the player says so. */
  private wake() {
    this.audio.resume();
    this.clock.getDelta();
    this.pace.settle();
  }

  private onContextLost = (e: Event) => {
    // Without this the browser never gives the context back.
    e.preventDefault();
    this.contextLost = true;
    this.pause();
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.lite = true;
    this.watchPace();
    this.buildQuality();
    this.resume();
  };

  private watchPace() {
    this.pace = new Pace(this.renderer.getContext() as WebGL2RenderingContext, () => (this.mode === 'phone' ? [0.45, 1] : [0.55, 1]));
  }

  /** Everything whose cost depends on the mode. Rebuilt when the mode changes. */
  private buildQuality() {
    const lite = this.lite;
    if (this.world) {
      this.scene.remove(this.world.group, this.slideView.group, this.powder.mesh);
      this.world.dispose();
      this.slideView.dispose();
      this.powder.dispose();
      this.scene.environment?.dispose();
      this.post.dispose();
    }
    // Laptops get the close-up snow detail on every setting; only phones skip it.
    this.world = new World(lite, !lite || this.mode !== 'phone');
    this.slideView = new AvalancheView(lite);
    this.powder = new Powder(lite ? 900 : 2600);
    this.powder.density = lite ? 0.55 : 1;
    if (this.dust) {
      this.scene.remove(this.dust.mesh);
      this.dust.dispose();
    }
    this.dust = new DiamondDust(!lite ? 1300 : this.mode === 'phone' ? 260 : 700);
    this.scene.add(this.world.group, this.slideView.group, this.powder.mesh, this.dust.mesh);
    this.scene.environment = this.world.environment(this.renderer);
    this.scene.environmentIntensity = 0.45;
    // A tighter box keeps the light version's smaller shadow map sharp around the skier.
    const reach = lite ? 34 : 55;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.updateProjectionMatrix();
    // Full quality on a laptop gets crisp, Steep-sharp shadows. The calibration still drops to light if it costs too much.
    const size = this.mode === 'laptop' ? (lite ? 2048 : 4096) : lite ? 1024 : 2048;
    this.renderer.shadowMap.type = lite && this.mode === 'phone' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.post = new Post(this.renderer, this.scene, this.camera, lite);
    // Shadow type is compiled into materials that outlive this rebuild.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
    this.pace.settle();
    this.resize();
    this.advance(0);
  }

  // --- State -----------------------------------------------------------------

  getState(): GameState {
    return this.state;
  }

  /** A menu button was pressed. */
  click(): void {
    this.audio.unlock();
    this.audio.click();
  }

  courseId(): string {
    return course.id;
  }

  /** 0..1 from the settings: how hard speed and hits shake the view. */
  setShake(amount: number): void {
    this.shakeScale = Math.max(0, Math.min(1, amount));
  }

  setSound(music: number, effects: number): void {
    this.audio.setLevels(music, effects);
  }

  setRide(ride: Ride): void {
    // Everyone races on what you race on. The sleigh is yours alone: they take sledges against it.
    this.ride = ride;
    const theirs: Ride = ride === 'skis' ? 'skis' : 'sledge';
    for (const p of [this.skier, ...this.rivals.map((r) => r.skier)]) p.sled = theirs === 'sledge';
    this.models.forEach((m, i) => m.setRide(i === 0 ? ride : theirs));
    this.gearUp();
  }

  /** You leave your skis or sledge behind to go gliding. */
  private gearUp() {
    const me = this.models[0]!;
    me.onFoot = !!course.flying;
    this.skier.sled = !course.flying && this.ride !== 'skis';
    this.skier.heavy = !course.flying && this.ride === 'sleigh';
    me.setRide(this.ride);
  }

  setOutfit(outfit: Outfit): void {
    this.outfit = outfit;
    this.models[0]!.wear(outfit);
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'phone' && !this.lite) {
      this.lite = true;
      this.buildQuality();
    }
    this.framesToTest = 5;
  }

  /** Pick a track (or 'outrun') and show its mountain behind the menu. */
  /** The course has changed but the mountain has not been rebuilt for it yet. */
  private worldDue = false;

  private buildWorld() {
    this.worldDue = false;
    this.world.refresh();
    this.scene.environment?.dispose();
    this.scene.environment = this.world.environment(this.renderer);
    this.advance(0);
  }

  select(id: string): void {
    if (this.state === 'playing') return;
    if (this.challenge && this.challenge.run.id !== id) this.challenge = null;
    const next = courseById(id);
    if (next !== course) {
      setCourse(next);
      this.ghost = null;
      // Rebuilding the mountain takes a moment. Let the tap show on screen first, then do it.
      this.worldDue = true;
      this.afterPaint('world', () => {
        if (course === next && this.worldDue) this.buildWorld();
      });
    }
    if (isRace() && this.ghost?.id !== id) {
      void loadGhost(id).then((run) => {
        // The player may have moved on to another track by the time it arrives.
        if (course.id === id && !this.ghost) this.ghost = run;
      });
    }
    if (this.challenge) this.ghost = this.challenge.run;
    else this.callHex(id);
    this.gearUp();
    if (!this.online) this.castRivals(course.flying || course.hunt ? [] : null);
    this.toGate();
    this.setState('ready');
    this.placeSkiers(1);
    this.advance(0);
  }

  /** The Hex ghost can race you here: a record run exists and you have gold. */
  hexGhostOpen(id: string): boolean {
    const track = trackById(id);
    return hasHexGhost(id) && medalOf(track, this.career.results[id]?.time) >= 3;
  }

  get hexRacing(): boolean {
    return this.racingHex;
  }

  /** Race the Hex record run's ghost (on) or your own best again (off). */
  raceHex(on: boolean): void {
    if (this.state === 'playing') return;
    this.racingHex = on;
    this.metGhost = false;
    if (on) this.callHex(course.id);
    else {
      this.hexRun = null;
      if (!this.challenge) {
        this.ghost = null;
        const id = course.id;
        void loadGhost(id).then((run) => {
          if (course.id === id && !this.ghost) this.ghost = run;
        });
      }
    }
  }

  /** Line up the Hex ghost on this track when it is the one to race. */
  private callHex(id: string) {
    if (this.hexRun?.id !== id) this.hexRun = null;
    if (!this.racingHex || this.challenge || !this.hexGhostOpen(id)) return;
    void hexGhost(id).then((run) => {
      if (!run || course.id !== id || !this.racingHex || this.challenge) return;
      this.hexRun = run;
      this.ghost = run;
    });
  }

  /** The friend whose ghost you are racing, if any. */
  get challenger(): { name: string; time: number; track: string } | null {
    const c = this.challenge;
    return c ? { name: c.name, time: c.run.time, track: c.run.id } : null;
  }

  /** Opened a friend's "beat my time" link: line up on their track with their ghost. */
  takeChallenge(c: Challenge): boolean {
    if (this.state !== 'ready' && this.state !== 'gameover') return false;
    const track = challengeTrack(c.run.id);
    if (!track) return false;
    this.leaveOnline();
    if (track !== TODAY && !TRACKS.includes(track)) visit(track);
    this.challenge = c;
    this.metGhost = false;
    this.select(track.id);
    RundotGameAPI.analytics.recordCustomEvent('challenge_opened', { course: track.id });
    return true;
  }

  /** Send your last finished race to friends as a "beat my time" link. */
  async shareRun(): Promise<ShareResult> {
    const run = this.lastRun;
    const track = run && trackById(run.id);
    if (!run || !track) return { outcome: 'failed' };
    return shareChallenge({ name: myName(), run }, track.name);
  }

  /** Line everyone up and clear the hill. */
  private toGate() {
    this.skier.reset();
    this.slide.reset();
    SkiPhysics.hazards = [];
    this.rivals.forEach((r) => r.reset());
    this.models.forEach((m) => m.reset());
    this.trails.forEach((t) => t.clear());
    this.powder.clear();
    this.holes.clear();
    this.world.restore();
    this.lanesFound.clear();
    this.routes.reset();
    this.talons.reset();
    this.talons.wide = this.mode === 'phone';
    this.bossCam.left = this.towView = 0;
    this.gold.reset();
    this.peakView.clear();
    risen.clear();
    this.focus = 1;
    this.focusing = false;
    this.shove = { side: 0, t: 9, landed: false };
    this.grip.side = 0;
    this.headway = { best: 0, since: 0 };
    this.gazePitch = this.gazeYaw = 0;
    this.asked = null;
    this.cine.left = this.cine.wait = this.locked = 0;
    this.eagle.clear();
    this.hunt.reset();
    this.chatter.reset();
    this.company = 0;
    this.ceremony = null;
    this.podium.visible = this.buzzed = false;
    this.ease = mercy(this.career, course.id);
    this.slide.mercy = (this.ease - 1) * 40;
    this.recorder.reset();
    this.chaseYaw = this.crashTimer = this.shake = this.flash = this.dip = this.dipVel = this.roll = 0;
    this.tape.clear();
    this.rewinding = null;
    this.rewindsLeft = REWINDS;
    this.shattered.clear();
    this.letters = 0;
    this.near = { text: '', id: this.near.id, until: 0 };
    this.runTime = 0;
    this.sinceFinish = -1;
    this.finishTimes = this.rivals.map(() => null);
    this.driftTier = 0;
    this.draft = this.thrust = this.aloft = this.soar = 0;
    this.skier.daring = true;
    this.glance.set(0, 0);
    this.punch = this.relish = this.buried = 0;
    this.hitStop = this.cinematic = this.accumulator = this.steer = this.thrown = this.tempo = 0;
    this.zone = zoneAt(0);
  }

  private get racingOnline(): boolean {
    return this.online?.racing === true && !this.online.alone;
  }

  /** Friends, invites and who is looking for a race. */
  readonly friends = new Friends({
    list: (list) => this.events.emit('friends', list),
    ping: (ping) => {
      this.audio.call();
      this.events.emit('ping', ping);
    },
  });
  /** Finish today's track every day to keep the streak. */
  readonly daily = new Daily((state) => this.events.emit('daily', state));

  /** Three small jobs a day. */
  readonly jobs = new Jobs((state, news) => {
    this.events.emit('jobs', state);
    if (!news) return;
    this.events.emit('jobDone', news);
    note('daily_job_done', { job: news.job.kind, all: news.all, streak: news.streak });
    // The open mountain tells its own riders. A race tells you here.
    if (!this.active) return;
    this.audio.escaped();
    this.events.emit('rating', { title: news.all ? 'All jobs done' : 'Job done', detail: news.all ? `${news.streak} day streak. +1 star` : news.job.text, level: 2, tone: 'perfect' });
  });
  /** Who is talking, what they say, and who gets to talk next. Every other letter gets a blip of their voice. */
  readonly chatter = Object.assign(new Chatter(), {
    onLetter: (who: number, letter: string, index: number) => {
      if (this.chatter.level !== 'voice' || index % 2 || !/[a-z0-9!?]/i.test(letter)) return;
      const r = this.rivals[who];
      if (!r) return;
      const tag = this.chatter.now?.radio ? null : this.tagX(r.skier);
      this.audio.speak(voiceOf(r.spec.name), letter, tag ?? 0);
    },
  });
  /** Seconds a rival has ridden within earshot, for small talk. */
  private company = 0;

  /** 'voice' talks and blips, 'text' only shows the bubbles, 'off' keeps everyone quiet. */
  setChatter(level: ChatterLevel): void {
    this.chatter.level = level;
    if (level === 'off') this.chatter.reset();
  }

  /** The eagle chase and the glider fly alone: the others call in over the radio from the lodge. */
  private get onRadio(): boolean {
    return !!(course.hunt || course.flying) && !this.racingOnline;
  }

  private shout(i: number, moment: Moment, force = false): boolean {
    const r = this.rivals[i];
    if (!r || this.racingOnline || this.watching !== null) return false;
    const radio = this.onRadio;
    if (!radio && (r.away || r.skier.dead)) return false;
    const where = { course: course.id, zone: course.zone, daily: course.id.startsWith('daily-'), sleigh: this.skier.heavy };
    return this.chatter.say(i, r.spec.name, moment, { radio, where, force });
  }

  /** Whoever is closest says something. Over the radio, whoever grabs the mic first. */
  private shoutNear(moment: Moment, force = false) {
    if (this.onRadio) {
      this.shout(Math.floor(Math.random() * this.rivals.length), moment, force);
      return;
    }
    const near = this.rivals
      .map((r, i) => ({ i, d: r.away || r.skier.dead ? Infinity : Math.abs(r.skier.distance - this.skier.distance) }))
      .sort((a, b) => a.d - b.d)[0]!;
    if (near.d < 90) this.shout(near.i, moment, force);
  }

  /** Someone has something to say about the finish. */
  private finishChat(place: number) {
    if (this.onRadio) {
      this.shoutNear(course.hunt ? 'eagleEscaped' : 'touchdown', true);
      return;
    }
    const track = trackById(course.id);
    const tier = track ? medalOf(track, this.runTime) : 0;
    const ahead = this.rivals.map((_, i) => i).filter((i) => this.finishTimes[i] !== null && !this.rivals[i]!.away);
    const others = this.rivals.map((_, i) => i).filter((i) => !this.rivals[i]!.away);
    const pick = (from: number[]) => from[Math.floor(Math.random() * from.length)];
    if (place === 1) {
      const who = pick(others);
      if (who !== undefined) this.shout(who, tier >= 4 ? 'hex' : tier >= 3 && Math.random() < 0.5 ? 'gold' : 'won', true);
    } else {
      const who = pick(ahead);
      if (who !== undefined) this.shout(who, 'lost', true);
    }
  }

  /** Riding side by side with nobody talking: somebody fills the silence. */
  private smallTalk(dt: number) {
    const me = this.skier;
    if (this.onRadio || this.racingOnline || me.dead || this.countdown > 0) return;
    const near = this.rivals.findIndex((r) => !r.away && !r.skier.dead && Math.abs(r.skier.distance - me.distance) < 28);
    this.company = near >= 0 ? this.company + dt : 0;
    if (near >= 0 && this.company > 4 && this.chatter.bored && this.shout(near, 'idle')) this.company = 0;
  }

  /** Friends to call as soon as there is a room to call them to. */
  private calling = new Set<string>();
  private seeking = false;
  /** The results on screen. */
  private shown: RunResult | null = null;

  /** Bring a friend to the race you are in, or open one for the two of you. */
  inviteFriend(id: string): void {
    const code = this.online?.code;
    if (code) return this.friends.invite(id, code);
    this.joinOnline('friends');
    this.calling.add(id);
  }

  /** 'quick' for anyone, 'friends' for a room of your own, or a room code. */
  joinOnline(how: string): void {
    if (this.state === 'playing') return;
    this.leaveOnline();
    this.seeking = how === 'quick';
    const look = Math.max(0, OUTFITS.findIndex((o) => o.jacket === this.outfit.jacket && o.trim === this.outfit.trim));
    this.online = new Online(
      this.friends,
      { look: packLook(look, this.outfit.pattern ?? 0, this.outfit.hat ?? 0), sled: this.skier.sled, sleigh: this.ride === 'sleigh' },
      {
        lobby: (lobby) => {
          this.events.emit('lobby', lobby);
          if (lobby && lobby.status !== 'racing' && this.state === 'ready') this.castRivals(lobby.seats.filter((x) => x.id !== lobby.you));
          // The race you were watching ended while you were looking away: no use staying paused in it.
          if (this.watching !== null && this.state === 'paused' && !this.online?.racing) this.setState('playing');
          if (lobby?.status !== 'waiting' || !lobby.code) return;
          for (const id of this.calling) this.friends.invite(id, lobby.code);
          this.calling.clear();
          // Nobody here yet: let everyone idling on the menu know.
          if (this.seeking && lobby.seats.length === 1) {
            this.seeking = false;
            this.friends.seek(lobby.code);
          }
        },
        start: (start) => this.beginOnline(start),
        news: () => this.lateNews(),
        line: (title, detail) => {
          if (this.state === 'playing') this.events.emit('rating', { title, detail, level: 0 });
        },
        shout: (i, text) => {
          this.audio.click();
          if (i >= 0) this.chatter.put(i, this.rivals[i]?.spec.name ?? '', text);
          else if (this.state === 'playing') this.events.emit('rating', { title: text, detail: '', level: 0 });
        },
        struck: (side) => {
          this.audio.knock();
          this.shake = Math.max(this.shake, 0.5);
          for (const e of this.skier.struck(side)) this.react(e);
        },
      },
    );
    void this.online.join(how);
  }

  leaveOnline(): void {
    if (!this.online) return;
    this.online.leave();
    this.watching = null;
    this.calling.clear();
    this.online = null;
    this.castRivals(null);
  }

  /** Back at the gate after an online race, waiting for the next one. */
  onlineAgain(): void {
    if (!this.online || this.state !== 'gameover') return;
    this.toGate();
    this.setState('ready');
    // The connection went during the race. Back into the same room, if it is still there.
    if (this.online.broken) this.joinOnline(this.online.room || 'quick');
    else this.online.ready();
  }

  /** Somebody came in, or gave up, while you were reading the results. */
  private lateNews(): void {
    const shown = this.shown;
    const net = this.online;
    if (this.state !== 'gameover' || !net?.racing || !shown?.race?.online) return;
    const order = shown.race.order.map((o): Finisher => {
      const i = o.out && o.id ? net.ids.indexOf(o.id) : -1;
      if (i < 0) return o;
      const time = net.timeOf(i);
      if (time !== null) return { ...o, time, out: undefined };
      return { ...o, out: net.hasLeft(i) ? 'left' : 'riding' };
    });
    this.shown = { ...shown, race: { ...shown.race, order: order.sort(byFinish) } };
    this.events.emit('result', this.shown);
  }

  onlineGo(): void {
    this.online?.go();
  }

  onlineInvite(): void {
    void this.online?.invite();
  }

  /** Dress the three other skiers as the people you are racing, or back as themselves. */
  private castRivals(racers: OnlineStart['racers'] | null) {
    // Two people in the same jacket cannot be told apart at speed, so on your screen the other one gets a spare.
    const worn = new Set([this.outfit.jacket]);
    const dress = (look: number) => {
      const own = unpackLook(look);
      const spare = worn.has(own.jacket) ? OUTFITS.find((o) => !worn.has(o.jacket)) : undefined;
      const on = spare ? { ...own, jacket: spare.jacket, trim: spare.trim, trousers: spare.trousers } : own;
      worn.add(on.jacket);
      return on;
    };
    this.rivals.forEach((r, i) => {
      const who = racers?.[i];
      const was = RIVALS[i]!;
      r.away = racers !== null && !who;
      r.spec = who ? { ...was, name: who.name, outfit: dress(who.look), ride: who.sleigh ? 'sleigh' : who.sled ? 'sledge' : 'skis' } : was;
      r.skier.sled = r.spec.ride !== 'skis';
      r.skier.heavy = r.spec.ride === 'sleigh';
      const model = this.models[i + 1]!;
      model.wear(r.spec.outfit);
      model.setRide(r.spec.ride);
      model.group.visible = !r.away;
    });
  }

  /** Say one of the quick lines to everybody in the race or the lobby. */
  emote(n: number): void {
    this.online?.emote(n);
  }

  /** From the results, back to the hill to see the others home. */
  watchRest(): void {
    if (!this.online?.racing || this.state !== 'gameover') return;
    this.beginOnline({ track: course.id, racers: this.online.stay(), watching: true });
  }

  /** Somebody is still out on the hill. */
  get othersRacing(): boolean {
    return this.racingOnline && this.rivals.some((r, i) => !r.away && this.online!.timeOf(i) === null && !this.online!.hasLeft(i));
  }

  private watchNext(by: number) {
    const on = this.rivals.map((_, i) => i).filter((i) => !this.rivals[i]!.away && !this.online!.hasLeft(i));
    const still = on.filter((i) => this.online!.timeOf(i) === null);
    const list = still.length ? still : on;
    if (!list.length) return;
    this.watching = list[(list.indexOf(this.watching ?? -1) + by + list.length * 2) % list.length]!;
    this.chaseYaw = this.rivals[this.watching]!.skier.yaw;
  }

  /** One step of somebody else's race. You are their shadow, so the camera, the sound and the map all follow them. */
  private stepWatch() {
    const net = this.online;
    if (!net?.racing) {
      this.watching = null;
      this.state = 'gameover';
      this.castRivals([]);
      this.toGate();
      this.setState('ready');
      return;
    }
    this.runTime = Math.max(0, net.clock);
    this.stepRivals();
    this.stepLine();
    const i = this.watching!;
    this.watchRest_ = net.timeOf(i) !== null || net.hasLeft(i) ? this.watchRest_ + STEP : 0;
    if (this.watchRest_ > 1.6) {
      this.watchRest_ = 0;
      this.watchNext(1);
    }
    const r = this.rivals[this.watching!]!;
    const { x, y, z, vx, vy, vz, yaw, pitch, grounded, tuck, braking, chute, hoverLeft } = r.skier;
    Object.assign(this.skier, { x, y, z, vx, vy, vz, yaw, pitch, grounded, tuck, braking, chute, hoverLeft, dead: false });
    this.steer = r.steer;
    this.stepPeak();
    this.zone = zoneAt(this.skier.distance);
  }

  private beginOnline({ track, racers, watching }: OnlineStart) {
    if (this.state === 'playing') this.state = 'gameover';
    this.castRivals(racers.length ? racers : null);
    this.select(track);
    this.play();
    this.hints = [];
    this.intro = 0;
    this.countdown = Math.max(0.1, -this.online!.clock);
    this.watching = null;
    if (watching) {
      this.firstPerson = false;
      this.watchNext(1);
    }
  }

  /** Start from the title, or drop straight back in after a crash. */
  /** The name picker is up: keys and pads leave the menu alone until it is done. */
  holdMenu = false;

  play(): void {
    if (this.state !== 'ready' && this.state !== 'gameover') return;
    if (this.holdMenu && this.state === 'ready') return;
    if (this.online && !this.online.racing) return;
    // Started before the new mountain was up, as online races do. Better now, behind the cut, than in the countdown.
    if (this.worldDue) this.buildWorld();
    this.audio.unlock();
    const fromMenu = this.state === 'ready';
    this.toGate();
    // The first race teaches the four moves and the second adds one more. After that you know.
    this.hints = [];
    this.hint = null;
    if (!this.career.results[course.id]) {
      if (course.id === TRACKS[0]!.id) this.hints = ['steer', 'jump', 'rocket', 'trick', 'drift', 'hit'];
    }
    // Introduce the ghost the first time it turns up.
    if (this.ghost && isRace() && !this.metGhost) {
      this.hints = [this.challenge ? 'rival' : this.ghost === this.hexRun ? 'hex' : 'ghost'];
      this.metGhost = true;
    }
    this.releaseInput();
    this.countdown = isRace() ? COUNTDOWN : 0;
    this.intro = isRace() && fromMenu ? INTRO : 0;
    this.setState('playing');
    if (this.countdown && !this.intro) this.callCountdown(COUNTDOWN);
    note('run_started', { mode: this.mode, course: course.id, kind: this.online ? (this.online.alone ? 'online_alone' : 'online') : isRace() ? 'race' : 'outrun', racers: this.online ? this.online.ids.length + 1 : 0 });
    reached('riding');
  }

  private endIntro() {
    this.intro = 0;
    this.callCountdown(COUNTDOWN);
  }

  private callCountdown(n: number) {
    this.audio.gate(n > 0 ? 1 : 9);
    if (n === 2) this.shout(Math.floor(Math.random() * this.rivals.length), 'start', true);
    this.events.emit('rating', { title: n > 0 ? String(n) : 'Go', detail: '', level: n > 0 ? 3 : 4 });
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.releaseInput();
    this.setState('paused');
  }

  togglePause(): void {
    if (this.state === 'paused') this.resume();
    else this.pause();
  }

  /** From the pause menu: same mountain, from the top. */
  restart(): void {
    if (this.state !== 'paused') return;
    // Nobody gets to rewind a race other people are in.
    if (this.racingOnline) return this.resume();
    this.state = 'gameover';
    this.play();
  }

  resume(): void {
    if (this.state === 'paused') this.setState('playing');
  }

  /** Jump to the results once the crash has landed its punch. */
  skipCrash(): void {
    if (this.state === 'playing' && this.intro > 0) return this.endIntro();
    if (this.state !== 'playing' || !this.skier.dead || this.crashTimer < 0.7) return;
    if (isRace() && !this.hunt.caught) this.getUp();
    else this.finish();
  }

  mute(): boolean {
    return this.audio.toggleMute();
  }

  /** Down and out, with a rewind there to take. */
  private get canRewind(): boolean {
    if (this.state !== 'playing' || !this.skier.dead || this.rewinding || this.watching !== null) return false;
    if (this.crashTimer < 0.3 || this.sinceFinish >= 0 || this.hunt.caught) return false;
    // Other people's races do not wait for you to go back in time.
    if (this.online?.racing) return false;
    if (isRace() ? this.crashTimer >= FALL_TIME : this.rewindsLeft <= 0) return false;
    return this.tape.target() >= 0;
  }

  /** Riders Republic style: pull the run back a few seconds and try that bit again. */
  rewind(): void {
    if (!this.canRewind) return;
    const at = this.tape.target();
    const to = this.tape.get(at)!;
    // On the endless run you get a few. In a race the clock pays: it never stopped, and it takes a fine on top.
    if (isRace()) this.runTime += REWIND_FINE;
    else this.rewindsLeft--;
    const me = this.skier;
    me.dead = false;
    this.eagle.release(me.speed);
    this.models[0]!.reset();
    this.trails[0]!.clear();
    this.rewinding = { path: this.tape.pathTo(at), to, at, t: 0 };
    this.crashTimer = this.hitStop = this.relish = this.cinematic = 0;
    this.shake = 0;
    this.flash = Math.max(this.flash, 0.3);
    this.audio.rewind();
    buzz(this.mode, 'medium');
    this.releaseInput();
  }

  /** The tape running back: the skier glides backwards along the road they came down. */
  private stepRewind(dt: number) {
    const r = this.rewinding!;
    r.t += dt;
    const u = Math.min(1, r.t / REWIND_SHOW);
    // Slow to start, quick in the middle, easing into the moment it stops.
    const k = u * u * (3 - 2 * u) * (r.path.length - 1);
    const i = Math.min(r.path.length - 2, Math.floor(k));
    const a = r.path[Math.max(0, i)]!;
    const b = r.path[Math.max(0, i + 1)] ?? a;
    const f = k - Math.max(0, i);
    const me = this.skier;
    me.x = a.x + (b.x - a.x) * f;
    me.y = a.y + (b.y - a.y) * f;
    me.z = a.z + (b.z - a.z) * f;
    me.yaw = a.yaw + (b.yaw - a.yaw) * f;
    me.pitch = a.pitch + (b.pitch - a.pitch) * f;
    me.vx = me.vy = me.vz = 0;
    me.grounded = true;
    this.chaseYaw = me.yaw;
    if (u >= 1) this.endRewind();
  }

  private endRewind() {
    const r = this.rewinding!;
    const me = this.skier;
    thaw(me, r.to.state);
    me.dead = false;
    me.grace = Math.max(me.grace, 1.4);
    this.tape.cut(r.at);
    // Whatever you smashed after this moment is standing again, and still solid.
    const passed = r.to.state['passed'] as Set<string> | undefined;
    for (const id of this.shattered) {
      if (passed?.has(id)) continue;
      this.world.show(id);
      this.shattered.delete(id);
    }
    this.talons.recover(me.distance);
    this.letters = r.to.letters;
    // Back up the hill is not stuck.
    this.headway = { best: me.distance, since: 0 };
    this.zone = zoneAt(me.distance);
    this.slide.fallBack(me.distance);
    this.models[0]!.reset();
    this.trails[0]!.clear();
    this.chaseYaw = me.yaw;
    this.rewinding = null;
    this.releaseInput();
    this.events.emit('rating', {
      title: 'Rewind',
      detail: isRace() ? `+${REWIND_FINE} s on the clock` : this.rewindsLeft > 0 ? `${this.rewindsLeft} left` : 'Last one',
      level: 2,
      tone: 'nice',
    });
  }

  private setState(next: GameState) {
    if (this.state === next) return;
    this.state = next;
    this.friends.busy(next === 'playing' || next === 'paused');
    this.syncMouse();
    this.song = null;
    this.score();
    this.events.emit('stateChange', next);
  }

  private finish() {
    const { score, distance, bestTrick } = this.skier;
    const race = isRace() ? this.settleRace() : null;
    // Taken in the eagle chase: no podium, it still has you.
    if (race && (!race.hunt || race.hunt.escaped)) this.stage(race.order.map((o) => (o.you ? 0 : 1 + this.rivals.findIndex((r) => r.spec.name === o.name))));
    if (race && !race.rings && !race.hunt && race.order.findIndex((o) => o.you) < 3) this.jobs.add('podium');
    if (race?.online) this.jobs.add('online');
    if (!race || !race.hunt || race.hunt.escaped) this.jobs.add('runs');
    if (race?.daily) this.jobs.add('event');
    this.jobs.save();
    const isBest = !race && score > this.best;
    if (isBest) {
      this.best = score;
      void this.saveBest();
    }
    this.shown = {
      score,
      distance,
      best: this.best,
      isBest,
      reason: race ? '' : REASONS[this.crashReason],
      place: race ? (race.place ?? race.order.findIndex((o) => o.you) + 1) : this.place(),
      thrown: Math.round(this.thrown),
      bestTrick,
      race,
    };
    this.events.emit('result', this.shown);
    this.setState('gameover');
    this.events.emit('ranking', null);
    const daily = race?.daily;
    if (!race || daily) {
      void rankRun(daily ? 'today' : 'default', daily ? timeToScore(race.time) : score, race?.time ?? this.runTime).then((ranking) => {
        if (this.state === 'gameover') this.events.emit('ranking', ranking);
      });
    }
    reached('finished_run');
    note('run_ended', {
      course: course.id,
      score,
      distance: Math.round(distance),
      reason: race ? 'finished' : this.crashReason,
      time: Math.round(this.runTime),
    });
  }

  /** Cut to the podium: everyone on the step they earned. */
  private stage(order: number[]) {
    const s = course.length + STAGE;
    const x = trackCenter(s);
    const base = new THREE.Vector3(x, height(x, -s), -s);
    this.ceremony = { order, base, time: 0, cheers: 0 };
    this.podium.position.copy(base);
    this.podium.visible = true;
    this.flash = 0.9;
    this.models.forEach((m) => (m.hold = null));
    this.trails.forEach((t) => t.clear());
  }

  private placeCeremony(dt: number) {
    const c = this.ceremony!;
    c.time += dt;
    c.order.forEach((who, place) => {
      const spot = SPOTS[place]!;
      const at = new THREE.Vector3(c.base.x + spot.x, c.base.y + spot.y, c.base.z + spot.z);
      if (place === 3) at.y = height(at.x, at.z);
      this.models[who]!.group.visible = true;
      this.models[who]!.act(ACTS[place]!, c.time + place * 0.7, at, spot.x * -0.12);
    });
    const mine = c.order.indexOf(0);
    if (mine > 2 || c.cheers >= 4 || c.time < 0.25 + c.cheers * 1.1) return;
    const side = c.cheers++ % 2 ? -1 : 1;
    this.debris.burst(new THREE.Vector3(c.base.x + side * 4, c.base.y + 1.5, c.base.z + 1), new THREE.Vector3(-side * 3, 12, 0), [0xffd23f, 0xff3d4f, 0x18a6e8, 0x3fe08c, 0xffffff], 40);
    if (c.cheers === 1) this.audio.escaped();
  }

  /** Work out the order, bank the result and see what it unlocked. */
  private settleRace(): RaceResult {
    const track = trackById(course.id)!;
    const time = this.finishTimes[this.rivals.length] ?? this.runTime;
    this.lastRun = null;
    const order: Finisher[] = [
      { name: 'You', time, you: true },
      ...this.rivals.filter((r) => !r.away).map((r) => {
        const i = this.rivals.indexOf(r);
        const left = Math.max(0, track.length - r.skier.distance);
        const home = this.finishTimes[i] ?? null;
        const known = { name: r.spec.name, time: home ?? Math.max(time + 0.05, this.runTime + left / 34), you: false };
        // Real people get a real time, or none.
        return this.racingOnline ? { ...known, id: this.online!.ids[i], out: home !== null ? undefined : this.online!.hasLeft(i) ? 'left' : 'riding' } : known;
      }),
    ];
    order.sort(byFinish);
    const place = order.findIndex((o) => o.you) + 1;
    const was = this.career.results[track.id];
    if (course.flying) {
      // Judged on rings, not on who you beat: there is nobody else up here.
      const all = Math.max(1, ringsOf(course.sections[0]!).length);
      const share = this.skier.ringsTaken / all;
      const place = share >= 0.85 ? 1 : share >= 0.6 ? 2 : share >= 0.35 ? 3 : 4;
      const best = this.career.results[track.id];
      const newBest = !best || place < best.place || (place === best.place && time < best.time);
      if (newBest) this.career = { ...this.career, results: { ...this.career.results, [track.id]: { place, time } } };
      this.events.emit('career', this.career);
      void this.saveCareer();
      return { daily: false, online: false, track: track.name, time, bestTime: Math.min(time, best?.time ?? Infinity), newBest, order, opened: null, rings: [this.skier.ringsTaken, all], place };
    }
    if (course.hunt) return this.settleHunt(track, time, order);
    // Only a run that reached the line can be sent as a challenge.
    if (this.finishTimes[this.rivals.length] != null) this.lastRun = this.recorder.finish(track.id, time, this.skier.sled ? 'sledge' : 'skis');
    const shareable = this.lastRun !== null;
    const times = medalTimes(track);
    const tier = shareable ? tierFor(times, time) : 0;
    const before = medalOf(track, was?.time);
    // Against real people it counts like any other race: your best time, the medal and the next track.
    if (this.online) {
      const index = TRACKS.indexOf(track);
      const after = index < 0 ? undefined : TRACKS[index + 1];
      const wasOpen = after ? unlocked(this.career, index + 1) : true;
      const newBest = shareable && (!was || time < was.time);
      if (shareable) {
        this.career = { ...this.career, results: { ...this.career.results, [track.id]: { place: Math.min(place, was?.place ?? 9), time: Math.min(time, was?.time ?? Infinity) } } };
        this.events.emit('career', this.career);
        void this.saveCareer();
      }
      const opened = after && !wasOpen && unlocked(this.career, index + 1) ? after.name : null;
      return { daily: false, online: true, track: track.name, time, bestTime: Math.min(time, was?.time ?? Infinity), newBest, order, opened, shareable, medal: times ? { tier, was: before, times } : undefined };
    }
    // Recording the Hex times: the quickest finish on each track is kept to export.
    const hexSaved = !!this.lastRun && isRecording() && recordHex(track, time, this.lastRun);
    if (hexSaved) this.events.emit('rating', { title: 'Hex record', detail: clock(time), level: 4, tone: 'perfect' });
    const index = TRACKS.indexOf(track);
    const after = index < 0 ? undefined : TRACKS[index + 1];
    // An old daily track from a link keeps no ghost: it would push out today's.
    if ((!was || time < was.time) && (track === TODAY || !track.id.startsWith('daily-'))) {
      this.ghost = this.recorder.finish(track.id, time, this.skier.heavy ? 'sleigh' : this.skier.sled ? 'sledge' : 'skis');
      void saveGhost(this.ghost);
    }
    const hexVs = !this.challenge && this.racingHex && this.hexRun?.id === track.id ? this.hexRun : null;
    const vs = this.challenge?.run.id === track.id ? { name: this.challenge.name, time: this.challenge.run.time } : hexVs ? { name: `${HEX_BY}'s Hex run`, time: times?.hex ?? hexVs.time } : undefined;
    // Race again and the friend's ghost is still the one to beat.
    if (this.challenge) this.ghost = this.challenge.run;
    else if (hexVs) this.ghost = hexVs;
    const wasOpen = after ? unlocked(this.career, index + 1) : true;
    const hadSleigh = sleighOpen(this.career);
    const bestTime = Math.min(time, was?.time ?? Infinity);
    const lost = place > 2 ? (this.career.losses?.[track.id] ?? 0) + 1 : 0;
    this.career = {
      losses: { ...this.career.losses, [track.id]: lost },
      results: { ...this.career.results, [track.id]: { place: Math.min(place, was?.place ?? 9), time: bestTime } },
    };
    this.events.emit('career', this.career);
    void this.saveCareer();
    const opened = after && !wasOpen && unlocked(this.career, index + 1) ? after.name : null;
    const sleigh = !hadSleigh && sleighOpen(this.career);
    const medal = times ? { tier, was: before, times } : undefined;
    const daily = track.id === TODAY.id;
    // Reaching the line on today's track keeps the daily streak going.
    const extended = daily && shareable && this.daily.finished();
    const streak = daily && shareable ? { days: this.daily.state.streak, extended } : undefined;
    return { daily, online: false, track: track.name, time, bestTime, newBest: !was || time < was.time, order, opened, shareable, vs, sleigh, streak, medal, hexSaved };
  }

  /** Eagle chase: a medal for how far you got before it caught you, gold for getting away. */
  private settleHunt(track: Track, time: number, order: RaceResult['order']): RaceResult {
    const escaped = !this.hunt.caught;
    const distance = Math.min(track.length, this.skier.distance);
    const share = distance / track.length;
    const place = escaped ? 1 : share >= 0.66 ? 2 : share >= 0.33 ? 3 : 4;
    const best = this.career.results[track.id];
    // Getting away faster is better; once caught, lasting longer is better.
    const newBest = !best || place < best.place || (place === best.place && (escaped ? time < best.time : time > best.time));
    if (newBest) this.career = { ...this.career, results: { ...this.career.results, [track.id]: { place, time } } };
    this.events.emit('career', this.career);
    void this.saveCareer();
    return {
      daily: false,
      online: false,
      track: track.name,
      time,
      bestTime: newBest ? time : best!.time,
      newBest,
      order,
      opened: null,
      place,
      hunt: { escaped, dodged: this.hunt.dodged, close: this.hunt.closeCalls, distance: Math.round(distance), length: track.length },
    };
  }

  private async loadCareer() {
    void this.jobs.load();
    void this.daily.load();
    try {
      const raw = await recall('career');
      const saved = raw ? (JSON.parse(raw) as Career) : null;
      if (saved && typeof saved.results === 'object') {
        // Yesterday's race is gone. Its result goes too.
        // So are times nobody could ski: a bug once saved some.
        const keep = Object.entries(saved.results).filter(([id, r]) => {
          const track = trackById(id);
          return track !== null && (!!track.hunt || r.time > fastestFair(track));
        });
        this.career = { results: Object.fromEntries(keep), losses: saved.losses ?? {} };
      }
    } catch {
      /* start fresh */
    }
    this.events.emit('career', this.career);
    if (this.state !== 'playing' && !this.challenge) this.select(nextTrack(this.career).id);
  }

  private async saveCareer() {
    await store('career', JSON.stringify(this.career));
  }

  private async loadBest() {
    try {
      this.best = Number(await recall('best-ski')) || 0;
    } catch {
      /* storage is unavailable outside RUN */
    }
  }

  private async saveBest() {
    await store('best-ski', String(this.best));
  }

  // --- Input -----------------------------------------------------------------

  private onPointerDown = (e: PointerEvent) => {
    if (!this.active) return;
    if (e.button === 1) {
      // Middle click: the air boost. Never the browser's autoscroll.
      e.preventDefault();
      this.nudgeQueued = true;
      return;
    }
    if (this.skier.dead) this.skipCrash();
    if (e.button === 2) {
      this.mouseBrake = true;
      return;
    }
    if (this.pointer) return;
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), moved: false };
    this.drag.set(0, 0);
  };

  private onPointerMove = (e: PointerEvent) => {
    // A mouse reports the right button through `buttons` when left is already held.
    if (e.pointerType === 'mouse') this.mouseBrake = (e.buttons & 2) !== 0;
    if (this.eyesOn && e.pointerType === 'mouse') {
      const turn = (v: number, by: number) => Math.max(-1, Math.min(1, v + by * 0.0032));
      this.glance.set(turn(this.glance.x, e.movementX), turn(this.glance.y, e.movementY));
      return;
    }
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.hypot(dx, dy) > 14) p.moved = true;
    // The centre follows a thumb that overshoots, so turning back responds at once.
    if (Math.abs(dx) > DRAG_RANGE) p.x = e.clientX - Math.sign(dx) * DRAG_RANGE;
    if (Math.abs(dy) > DRAG_RANGE) p.y = e.clientY - Math.sign(dy) * DRAG_RANGE;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v / DRAG_RANGE));
    this.drag.set(clamp(dx), clamp(dy));
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 2) {
      this.mouseBrake = false;
      return;
    }
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    // A quick tap that never became a drag is a jump.
    // On a phone the left side is for steering, where a short touch is usually a small correction.
    const steerSide = this.mode === 'phone' && e.clientX < window.innerWidth * 0.5 !== this.leftHanded;
    if (!p.moved && !steerSide && performance.now() - p.at < 260) this.jumpQueued = true;
    this.pointer = null;
    this.drag.set(0, 0);
  };

  /** The buttons are under the left thumb, so the right one steers. */
  leftHanded = false;

  /** Looking through your own eyes with a mouse in hand. */
  private get eyesOn(): boolean {
    return this.firstPerson && this.mode === 'laptop' && this.state === 'playing';
  }

  /** Hold on to the mouse while it steers your head, and hand it back for every menu. */
  private syncMouse() {
    const held = document.pointerLockElement === this.container;
    if (this.eyesOn && !held) {
      this.glance.set(0, 0);
      // Some pages do not allow it. Looking around still works, up to the edge of the window.
      const asked = this.container.requestPointerLock?.() as unknown as Promise<void> | undefined;
      asked?.catch?.(() => undefined);
    } else if (!this.eyesOn && held) document.exitPointerLock();
  }

  /** Esc lets go of the mouse before the key ever reaches the game, so treat that as pause. */
  private onLockChange = () => {
    if (document.pointerLockElement !== this.container && this.eyesOn) this.pause();
  };

  private onContextMenu = (e: Event) => e.preventDefault();

  /** What each key means, once the player has moved some of them. */
  private meaning = new Map<string, string>();

  setKeys(keys: Keys): void {
    this.releaseInput();
    this.meaning = readKeys(keys);
    this.keyChoice = keys;
  }

  private keyChoice: Keys = {};
  /** Lessons on the dive key already given this session, by kind. */
  private diveTaught = new Set<string>();

  /** What the dive key is called on this device. */
  private get diveKey(): string {
    return this.mode === 'phone' ? 'Dive' : keyName(keyFor(this.keyChoice, 'KeyZ'));
  }

  /** The first couple of frozen lakes and cracked-ice panes each come with a word about the dive key. */
  private teachDive() {
    const me = this.skier;
    if (!isRace() || me.dead || me.heavy || course.flying || this.watching !== null) return;
    const count = (kind: string) => [...this.diveTaught].filter((k) => k.startsWith(kind)).length;
    const lake = sectionAt('lake', me.distance, 90, 0);
    if (lake && me.distance < lake.s && count('lake') < 2 && !this.diveTaught.has(`lake:${course.id}:${lake.s}`)) {
      this.diveTaught.add(`lake:${course.id}:${lake.s}`);
      this.events.emit('rating', { title: 'Frozen lake ahead', detail: `Hold ${this.diveKey} into the ice to dive through`, level: 1 });
    }
    const lane = inLane(me.x, me.distance, 0.5);
    if (!lane || lane.w < 0.9) return;
    const wall = curtainS(lane.plan);
    const id = `ice:${course.id}:${lane.plan.start}`;
    if (me.distance < wall && wall - me.distance < Math.max(25, me.speed * 1.4) && count('ice') < 2 && !this.diveTaught.has(id)) {
      this.diveTaught.add(id);
      this.events.emit('rating', { title: 'Cracked ice', detail: me.speed < CURTAIN_SPEED ? `Too slow to break it. Hold ${this.diveKey} to ram it` : `Hold ${this.diveKey} to ram it`, level: 1 });
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.active) return;
    // Sliders keep their own keys, apart from the way out.
    if (e.target instanceof HTMLInputElement && e.code !== 'Escape') return;
    // Menus keep their usual keys. Only skiing listens to the player's own.
    const code = this.state === 'playing' ? (this.meaning.get(e.code) ?? e.code) : e.code;
    if (/^(Arrow|Space)/.test(e.code) || (this.state === 'playing' && !e.ctrlKey && !e.metaKey && this.meaning.get(e.code))) e.preventDefault();
    if (e.repeat) return;
    if (code === 'Escape' || code === 'KeyP') return this.togglePause();
    if (this.holdMenu && this.state === 'ready') return;
    if (this.state === 'ready' && /^(ArrowUp|KeyW)$/.test(code)) this.events.emit('menu', 'up');
    if (this.state === 'ready' && /^(ArrowDown|KeyS)$/.test(code)) this.events.emit('menu', 'down');
    if (this.state === 'ready' && /^(ArrowLeft|ArrowRight|KeyA|KeyD)$/.test(code)) this.events.emit('menu', 'ride');
    if (this.watching !== null && this.state === 'playing' && /^(Space|Enter|KeyA|KeyD|ArrowLeft|ArrowRight)$/.test(code)) {
      return this.watchNext(/KeyA|ArrowLeft/.test(code) ? -1 : 1);
    }
    if (code === 'Space' || code === 'Enter') {
      if (this.state === 'paused') return this.resume();
      if (this.state !== 'playing') return this.play();
      if (this.intro > 0) return this.endIntro();
      if (this.skier.dead) return this.skipCrash();
      this.jumpQueued = true;
    }
    if (code === 'KeyV') this.toggleView();
    // On the snow: tap to kick, hold to grab. In the air they are tricks.
    if (this.skier.grounded || this.skier.clearance < 1.5) {
      if (code === 'KeyQ') this.strikeDown(-1);
      if (code === 'KeyE') this.strikeDown(1);
    } else {
      // Every key has a trick of its own. Only a fresh press counts, never one held since the ground.
      const way = TRICK_KEYS[code];
      if (way) this.asked = { way, left: 0.45 };
    }
    if (this.online && /^Digit[1-4]$/.test(code)) this.emote(Number(code.slice(5)) - 1);
    if (code === 'KeyR') this.unleash();
    // Rewind shares the adrenaline key: one only works alive, the other only after a fall. Z stays the dive.
    if (code === 'KeyR' || code === 'Backspace') this.rewind();
    if (code === 'KeyM') this.mute();
    if (code === 'KeyH') this.events.emit('clean', undefined);
    if (code === 'KeyW' || code === 'ArrowUp') this.tempo = Math.min(1, this.tempo + 0.2);
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const code = this.meaning.get(e.code) ?? e.code;
    this.keys.delete(e.code);
    this.keys.delete(code);
    if (code === 'KeyQ') this.strikeUp(-1);
    if (code === 'KeyE') this.strikeUp(1);
  };

  private onPad = (action: PadAction, down: boolean) => {
    if (action === 'jump' || action === 'brake' || action === 'focus') {
      if (!down) return this.press(action, false);
      if (action === 'jump' && this.state === 'paused') return this.resume();
      if (action === 'jump' && this.state !== 'playing') return this.play();
      if (action === 'jump' && this.intro > 0) return this.endIntro();
      if (action === 'jump' && this.skier.dead) return this.skipCrash();
      if (action === 'focus' && this.skier.dead) return this.rewind();
      if (action === 'brake' && this.state !== 'playing') return this.events.emit('menu', 'back');
      return this.press(action, true);
    }
    if (action === 'hitL' || action === 'hitR') {
      const side = action === 'hitL' ? -1 : 1;
      return down ? this.strikeDown(side) : this.strikeUp(side);
    }
    if (action === 'look' || action === 'rage' || action === 'one' || action === 'dive') return this.press(action, down);
    // D-pad up in a run is the air boost; in the menus it still moves up.
    if (action === 'up' && down && this.state === 'playing') {
      this.nudgeQueued = true;
      return;
    }
    if (!down) return;
    if (action === 'view') this.toggleView();
    else if (action === 'pause') this.togglePause();
    else if (this.state !== 'playing') this.events.emit('menu', action);
  };

  private releaseInput = () => {
    this.keys.clear();
    this.buttons.clear();
    this.letGo();
    this.pointer = null;
    this.drag.set(0, 0);
    this.mouseBrake = this.jumpQueued = false;
  };

  /** On-screen buttons. */
  press(button: Button, down: boolean): void {
    if (!down) {
      this.buttons.delete(button);
      if (button === 'hit') this.strikeUp(0);
      return;
    }
    this.buttons.add(button);
    if (button === 'jump') this.jumpQueued = true;
    if (button === 'rage') this.unleash();
    if (button === 'rewind') this.rewind();
    if (button === 'nudge') this.nudgeQueued = true;
    if (button === 'hit') this.strikeDown(0);
  }

  /** Swap between the chase camera and first person. */
  toggleView(): void {
    this.firstPerson = !this.firstPerson;
    this.syncMouse();
  }

  private unleash() {
    if (this.state !== 'playing' || !this.skier.unleash()) return;
    this.audio.rage();
    this.flash = 0.5;
    this.shake = 0.35;
    this.events.emit('rating', { title: 'Unstoppable', detail: 'Smash through anything', level: 2 });
    this.shoutNear('rage');
  }

  private takeNudge(): boolean {
    const asked = this.nudgeQueued;
    this.nudgeQueued = false;
    return asked;
  }

  private readInput(): SkiInput {
    if (this.autopilot) return drive(this.skier);
    const held = (button: Button | null, ...codes: string[]) =>
      (button && this.buttons.has(button)) || codes.some((c) => this.keys.has(c)) ? 1 : 0;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const pushing = held(null, 'KeyW', 'ArrowUp') || this.pad.pitch < -0.5;
    // Fine near the middle, full at the end. Up and down only count when clearly meant.
    const dragX = Math.sign(this.drag.x) * Math.pow(Math.abs(this.drag.x), 1.25);
    const dragY = Math.abs(this.drag.y) > 0.5 && Math.abs(this.drag.y) > Math.abs(this.drag.x) * 1.4 ? this.drag.y : 0;
    this.tempo = THREE.MathUtils.clamp(this.tempo + (pushing ? (this.tempo < 0.6 ? 0.4 : -0.12) : -0.55) * STEP, 0, 1);
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    const me = this.skier;
    // Holding jump in the air throws tricks for as long as there is sky for them.
    const holding = held('jump', 'Space') === 1 && !me.grounded && me.airTime > 0.22;
    this.airHold = holding ? this.airHold + STEP : 0;
    const sky = !this.grip.side && !me.grounded && me.clearance > 1.2;
    // Your head settles back to the fall line when the mouse rests.
    this.glance.multiplyScalar(Math.exp(-STEP * 0.9));
    const gaze = this.eyesOn ? Math.sign(this.glance.x) * Math.max(0, Math.abs(this.glance.x) - 0.05) * 1.5 : 0;
    // A stick, a thumb or the mouse already says how much. Keys have to be told apart by how long they are held.
    const steer = clamp(dragX + gaze + this.pad.steer + this.keyStick.step(STEP, held(null, 'KeyD', 'ArrowRight') - held(null, 'KeyA', 'ArrowLeft')));
    // Pull back (drag down / S) lifts the nose.
    const pitch = clamp(dragY + (Math.abs(this.pad.pitch) > 0.4 ? this.pad.pitch : 0) + held(null, 'KeyS', 'ArrowDown') - held(null, 'KeyW', 'ArrowUp'));
    // S slows you down on the snow, and slides you through a turn, the same as on the open mountain. Held through a back
    // flip it is still the flip key on landing: it only brakes once you have let go, or after a moment.
    const pulling = held(null, 'KeyS', 'ArrowDown') === 1;
    this.flipping = !pulling || me.dead ? 0 : me.grounded ? Math.max(0, this.flipping - STEP) : 0.45;
    // Which way you point picks the trick.
    const way: TrickWay = steer < -0.4 ? 'left' : steer > 0.4 ? 'right' : pitch < -0.4 ? 'up' : pitch > 0.4 ? 'down' : 'any';
    if (this.asked && (me.move || me.grounded || (this.asked.left -= STEP) <= 0)) this.asked = null;
    // Holding jump throws tricks for you on a phone, where there are no keys for them.
    const named = this.asked?.way ?? (this.airHold > 0.08 && this.mode === 'phone' ? way : null);
    // Flips are yours to turn and yours to stop. A key still down from the snow does not count.
    if (me.grounded) this.flipReady = false;
    else if (Math.abs(pitch) < 0.2) this.flipReady = true;
    return {
      steer,
      pitch,
      brake: this.mouseBrake || held('brake', 'ShiftLeft', 'ShiftRight') === 1 || (pulling && me.grounded && this.flipping <= 0),
      oneSki: held('one', 'KeyC') === 1,
      nudge: this.takeNudge(),
      jump,
      tempo: this.tempo,
      trick: sky ? named : null,
      greedy: this.asked !== null,
      flip: !me.grounded && this.flipReady ? pitch : 0,
      dive: held('dive', 'KeyZ') === 1,
    };
  }

  // --- Loop ------------------------------------------------------------------

  private frame = () => {
    this.frameId = requestAnimationFrame(this.frame);
    const raw = this.clock.getDelta();
    if (this.contextLost || this.held) return;
    // Background tabs report huge gaps. They say nothing about the machine.
    if (raw > 0.25) this.pace.settle();
    const began = performance.now();
    this.pad.poll(this.onPad);
    this.advance(Math.min(raw, 0.1));
    this.pace.begin();
    this.renderNow();
    this.pace.end();
    // A level picked by hand stays exactly where it was put.
    if (!this.graphics && this.pace.step(raw, performance.now() - began, FRAME_TARGET, 'medium')) this.resize();
    if (this.state === 'ready' && this.framesToTest > 0 && --this.framesToTest === 0) this.calibrate();
  };

  /** Time real frames on this machine, waiting for the GPU each time. */
  private timeFrames(count: number): number {
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const finish = () => {
      this.renderNow();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    };
    // The first couple pay for shader compiles and uploads.
    finish();
    finish();
    const times: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = performance.now();
      finish();
      times.push(performance.now() - t);
    }
    return times.sort((a, b) => a - b)[count >> 1]!;
  }

  /** 0 picks for you. 1 to 4 run from smoothest to best looking, and stay where you put them. */
  setGraphics(level: number): void {
    this.graphics = level;
    // Dragging the slider passes through every level. Only rebuild for the one it stops on, after the screen has updated.
    this.afterPaint('graphics', () => this.applyGraphics(this.graphics), 220);
  }

  private pending = new Map<string, number>();

  /** Run heavy work once the browser has drawn the frame that answers the tap. A newer call with the same key replaces it. */
  private afterPaint(key: string, work: () => void, wait = 0) {
    const old = this.pending.get(key);
    if (old !== undefined) clearTimeout(old);
    requestAnimationFrame(() => {
      const earlier = this.pending.get(key);
      if (earlier !== undefined) clearTimeout(earlier);
      const id = window.setTimeout(() => {
        this.pending.delete(key);
        work();
      }, wait);
      this.pending.set(key, id);
    });
  }

  private applyGraphics(level: number): void {
    if (level === 0) {
      this.framesToTest = 30;
      return;
    }
    const lite = level < 4;
    if (lite !== this.lite) {
      this.lite = lite;
      this.buildQuality();
    }
    this.resolution = [1, 0.55, 0.78, 1, 1][level] ?? 1;
    this.resize();
  }

  /** Pick the best graphics this machine can hold at a smooth frame rate. Runs on the title screen. */
  calibrate(): void {
    if (this.graphics) return;
    this.resolution = 1;
    this.resize();
    let ms = this.timeFrames(5);
    if (this.lite && this.mode === 'laptop' && ms < 5) {
      this.lite = false;
      this.buildQuality();
      ms = this.timeFrames(5);
      if (ms > 12) {
        this.lite = true;
        this.buildQuality();
        ms = this.timeFrames(3);
      }
    }
    this.resolution = THREE.MathUtils.clamp(Math.sqrt(12 / ms), 0.5, 1);
    this.resize();
  }

  /** Share of full resolution being drawn. Falls on slow machines, recovers on fast ones. */
  private get resolution(): number {
    return this.pace.scale;
  }
  private set resolution(share: number) {
    this.pace.scale = share;
    this.pace.settle(1.2);
  }

  private get timeScale(): number {
    // Other people's time does not slow down for your tricks.
    if (this.racingOnline) return this.hitStop > 0 ? 0.5 : 1;
    if (this.skier.dead && this.crashTimer < (isRace() ? 0.3 : 0.55)) return 0.28;
    // Near stand-still, so a glance over the shoulder never costs you the race.
    if (this.cinematic > 0) return isRace() ? 0.14 : 0.35;
    if (this.hitStop > 0) return 0.06;
    // Time to enjoy the view.
    if (this.lookingBack && this.eagle.hunting) return 0.4;
    if (this.bossCam.left > 0 && !this.skier.dead) {
      // Out over the boss drop: slowest in the middle of the swing.
      const u = 1 - this.bossCam.left / this.bossCam.length;
      return 0.3 + 0.7 * Math.pow(Math.abs(u * 2 - 1), 1.3);
    }
    if (this.cine.left > 0) {
      // Slowest at the top of the trick, quick in and out.
      const u = 1 - this.cine.left / this.cine.length;
      return 0.24 + 0.5 * Math.pow(Math.abs(u * 2 - 1), 1.6);
    }
    if (this.relish > 0) return 0.4;
    if (this.focusing) return FOCUS_SPEED;
    return 1;
  }

  private get lookingBack(): boolean {
    return this.state === 'playing' && !this.skier.dead && (this.keys.has('KeyB') || this.buttons.has('look'));
  }

  /** Advance the game by `dt` seconds. Public so tests can run it without animation frames. */
  advance(dt: number) {
    this.stepFocus(dt);
    const scale = this.state === 'playing' ? this.timeScale : 1;
    const gameDt = dt * scale;
    this.time += gameDt;
    if (this.state === 'playing') {
      // Freeze first, then savour it.
      if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dt);
      else this.relish = Math.max(0, this.relish - dt);
      this.cinematic = Math.max(0, this.cinematic - dt);
      this.cine.left = this.skier.move && !this.skier.dead ? Math.max(0, this.cine.left - dt) : 0;
      this.cine.wait = Math.max(0, this.cine.wait - dt);
      this.bossCam.left = this.skier.dead ? 0 : Math.max(0, this.bossCam.left - dt);
      this.towView += ((this.skier.towed && !this.firstPerson ? 1 : 0) - this.towView) * (1 - Math.exp(-3 * dt));
      if (this.rewinding) {
        // Everyone else holds still while the tape runs back, so it costs nobody any time.
        this.accumulator = 0;
        this.stepRewind(dt);
      } else {
        this.accumulator += gameDt;
        while (this.accumulator >= STEP) {
          this.accumulator -= STEP;
          this.fixedStep();
        }
        const me = this.skier;
        if (!me.dead && this.intro <= 0 && this.countdown <= 0 && this.watching === null && this.sinceFinish < 0) this.tape.record(gameDt, me, this.letters, !!course.flying);
      }
      if (this.skier.dead) {
        this.crashTimer += dt;
        if (isRace() && !this.hunt.caught && this.crashTimer >= FALL_TIME) this.getUp();
        else if (this.crashTimer >= CRASH_TIME) this.finish();
      } else if (this.sinceFinish >= 0) {
        this.sinceFinish += dt;
        if (this.sinceFinish > 2.4) this.finish();
      }
    }
    this.score();
    this.shake = Math.max(0, this.shake - dt * 1.1);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.punch *= Math.exp(-dt * 4.5);
    // Still swinging from the talons behind the results.
    if (this.state === 'gameover' && this.models[0]!.hold) for (let t = Math.min(dt, 0.05); t > 0; t -= STEP) this.models[0]!.stepRagdoll(STEP);
    this.placeSkiers(gameDt);
    this.placeEagle(this.rewinding ? 0 : this.skier.dead ? dt : gameDt);
    if (course.hunt) this.hunt.draw(this.eagle, this.time);
    this.spray(gameDt);
    this.placeCamera(dt);
    this.camera.updateMatrixWorld();
    this.models[0]!.holdUp(this.camera);
    this.smother(dt);
    this.light();

    const eye = this.camera.position;
    const p = this.skier;
    this.world.setCollapse(this.slide.fall, this.slide.towerS, this.slide.towerSide);
    this.world.boarded = p.cable ? { x: p.x - p.cable.off, y: p.y, s: p.distance, sway: p.cable.off } : null;
    this.world.update(eye, gameDt, this.time);
    const drop = this.powder;
    this.slideView.light({ sun: this.sun.color, sky: this.hemi.color, fog: this.fog.color, fogNear: this.fog.near, fogFar: this.fog.far });
    this.slideView.update(gameDt, this.time, this.slide.active, this.slide.under, this.slide.distance, this.slideLead, (...a) => drop.spawn(...a));
    this.slideView.setBoulders(this.slide.boulders);
    this.powder.update(gameDt);
    this.debris.update(gameDt);
    this.gold.group.visible = this.cine.left <= 0;
    this.gold.eyes = this.firstPerson;
    this.gold.update(p.distance, this.time, gameDt, this.chest.set(p.x + p.vx * 0.03, p.y + 0.9, p.z + p.vz * 0.03));
    this.shock.update(gameDt);
    this.holes.update(gameDt);
    // At 400 km/h the skis trail white-hot sparks.
    this.burner.update(gameDt, this.time, p.dead || (p.plunge && !p.sled) ? 0 : (p.hoverLeft > 0 ? 1 : p.drifting ? 0.3 + p.charge * 0.35 : p.overdrive > 0 || p.rageTime > 0 ? 1 : p.talon ? 0.55 : 0), p, p.drifting ? p.charge : -1);
    this.beacon.update(p.distance, this.time, this.state === 'playing' && !p.dead && this.cine.left <= 0 && this.sinceFinish < 0);
    this.line.update(p.distance, p.speed, this.time, this.state === 'playing' && !p.dead ? this.focusShown : 0);
    const peak = peakNear(p.distance, PEAK_WARNING + 40, 60);
    this.peakView.update(peak, peak ? (risen.get(peak.s) ?? 0) : 0, this.world.snowMat);
    const riding = this.state === 'playing' && !p.dead;
    const rush = riding ? Math.min(1, Math.max(0, p.speed - 24) / 36 + (p.overdrive > 0 ? 0.35 : 0)) : 0;
    this.snowfall.update(this.time, eye, p, riding ? 0.018 + rush * 0.07 : 0, rush);
    // The snow surface streaming under you: from a brisk cruise up, brighter the faster you go.
    const skim = riding && p.grounded && p.surf <= 0 && !course.flying && this.cine.left <= 0 ? THREE.MathUtils.clamp((p.speed - 18) / 40, 0, 1) : 0;
    this.groundRush.update(p, skim * this.powder.density, (x, z) => groundUnder(x, z, p.y));
    this.dust?.update(eye, this.time % 1000, this.sun.color, (1 - this.airDark) * DUST[this.zone % ZONES.length]!);

    this.audio.update({
      speed: p.speed * 1.35,
      grounded: p.grounded,
      carve: Math.abs(p.lean),
      skid: Math.max(p.skid, p.chatter * 0.7),
      snow: p.snow,
      chatter: p.chatter,
      braking: p.braking || p.drifting,
      active: riding,
      danger: this.danger,
      tunnel: tunnelAt(p.distance) ? 1 : 0,
      raging: p.rageTime > 0,
      // Hit-stop is too short to hear as slow motion.
      slow: this.hitStop > 0 ? 1 : scale,
      surfing: p.surf > 0,
      eyes: this.firstPerson,
      bells: p.heavy,
      beat: p.heavy ? this.models[0]!.gallops : undefined,
      sledge: p.sledge,
      heel: Math.abs(p.heel),
    });
    this.senses(dt, riding);
    this.vapour();
    this.chatter.step(dt);
    if (riding) this.smallTalk(dt);
    if (riding && this.watching === null && p.speed * 3.6 >= 260) this.jobs.add('speed');
    const deck = riding && p.grounded ? deckAt(p.x, p.distance) : null;
    const onDeck = deck !== null && p.y > deck - 1;
    if (onDeck && !this.onDeck && this.watching === null) {
      this.jobs.add('bridge');
      this.shoutNear('bridge');
    }
    this.onDeck = onDeck;
    this.emitTick();
  }

  /** White lines off the wing tips, and a hint of what to press when there is nothing under you. */
  private vapour() {
    for (const p of [this.skier, ...this.rivals.map((r) => r.skier)]) {
      if (p.dead || p.hoverLeft <= 0) continue;
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      for (const side of [-1.3, 1.3]) {
        for (let k = 0; k < 2; k++) {
          const u = k * 0.4 + Math.random() * 0.3;
          this.powder.spawn(p.x + cos * side + sin * u, p.y + 1.15, p.z - sin * side + cos * u, p.vx * 0.12, p.vy * 0.12, p.vz * 0.12, 0.1, 0.9, 0.55, 1.6, 1.2);
        }
      }
    }
  }

  /** What only you would feel in first person: your heart going, and the snow your own skis throw in your face. */
  private senses(dt: number, riding: boolean) {
    if (!riding || !this.firstPerson || this.cine.left > 0) return;
    const p = this.skier;
    const thrill = Math.min(1, Math.max(this.danger * 1.2, (p.speed - 48) / 34, p.grounded ? 0 : p.clearance / 22));
    this.pulse -= dt * (1.1 + thrill * 1.5);
    if (this.pulse <= 0) {
      this.pulse = 1;
      if (thrill > 0.25) this.audio.heart(Math.min(1, thrill));
    }
    if (!p.grounded || p.cable) return;
    const hard = Math.max(Math.abs(this.steer) - 0.35, p.drifting ? 0.9 : 0, p.braking ? 0.8 : 0) + Math.max(0, p.speed - 40) / 90;
    const n = Math.floor(hard * 150 * dt * this.powder.density + Math.random());
    const cos = Math.cos(p.yaw);
    const sin = Math.sin(p.yaw);
    for (let i = 0; i < n; i++) {
      const side = Math.abs(this.steer) > 0.35 ? -Math.sign(this.steer) : Math.random() < 0.5 ? -1 : 1;
      const ahead = 1.4 + Math.random() * 1.4;
      const out = side * (0.35 + Math.random() * 0.8);
      this.powder.spawn(
        p.x - sin * ahead + cos * out, p.y + 0.15, p.z - cos * ahead - sin * out,
        p.vx * 0.72 + cos * side * 2.5, p.vy * 0.8 + 3.5 + Math.random() * 3.5, p.vz * 0.72 - sin * side * 2.5,
        0.05 + Math.random() * 0.1, 0.45 + Math.random() * 0.3, 0.9, 1.4, 0.4,
      );
    }
  }

  /** The music follows the danger: menu, race, and something much worse once the mountain is coming. */
  private score() {
    const racing = this.state === 'playing' || this.state === 'paused';
    const chased = racing && ((this.slide.active && !this.slide.under) || !!course.hunt) && this.sinceFinish < 0;
    const song = chased ? 'chase' : racing ? 'race' : 'menu';
    if (song === this.song) return;
    this.song = song;
    this.audio.playMusic(song, this.state === 'paused');
  }

  /** 0..1 as the avalanche closes in. */
  private get danger(): number {
    const p = this.skier;
    if (p.surf > 0) return 0;
    if (!this.slide.active) return this.state === 'playing' && this.sinceFinish < 0 ? this.slide.omen(p.distance) * 0.35 : 0;
    // Whichever part of it is nearest: behind you, or coming down the bank beside you.
    const beside = -this.slide.depthAt(p.distance, p.x - trackCenter(p.distance));
    return THREE.MathUtils.clamp(Math.max(1 - (p.distance - this.slide.distance) / 62, 0.9 - beside / 22) + this.buried * 0.5, 0, 1);
  }

  private fixedStep() {
    const me = this.skier;
    if (this.intro > 0) {
      this.intro -= STEP;
      if (this.intro <= 0) this.endIntro();
      return;
    }
    if (this.countdown > 0) {
      const before = Math.ceil(this.countdown);
      this.countdown = Math.max(0, this.countdown - STEP);
      if (Math.ceil(this.countdown) < before) this.callCountdown(Math.ceil(this.countdown));
      return;
    }
    if (this.watching !== null) return this.stepWatch();
    const done = this.sinceFinish >= 0;
    if (!me.dead || isRace()) this.runTime += STEP;
    if (isRace() && !done) this.recorder.sample(this.runTime, me);
    if (me.dead) this.models[0]!.stepRagdoll(STEP);
    else {
      const input: SkiInput = done ? { steer: drive(me).steer, pitch: 0, brake: true } : this.readInput();
      // Only enough to take the edge off a thumb. The keys are eased already.
      const easing = this.keyStick.value ? 0.4 : Math.abs(input.steer) > Math.abs(this.steer) && input.steer * this.steer >= 0 ? 0.12 : 0.2;
      this.steer += (input.steer - this.steer) * easing;
      this.stepHint();
      SkiPhysics.hazards = this.slide.boulders;
      if (done) me.grace = 1;
      // At a chasm the jump button reaches for the talons instead, and lets go of them.
      const talon: TalonEvent[] = [];
      const grabbed = !done && isRace() && this.talons.press(me, !!input.jump, talon);
      for (const e of me.step(STEP, { ...input, jump: grabbed ? false : input.jump, steer: this.steer })) this.react(e);
      if (isRace() && !done) talon.push(...this.talons.step(me));
      for (const e of talon) this.reactTalon(e);
      this.spotLane();
      this.teachDive();
      // Sparks change colour as the boost builds, with a note for each step.
      const tier = !me.drifting ? 0 : me.charge >= 1 ? 3 : me.charge > 0.6 ? 2 : me.charge > 0.28 ? 1 : 0;
      if (tier > this.driftTier) {
        this.audio.coin(tier * 3);
        buzz(this.mode, 'light');
      }
      this.driftTier = tier;
      if (!done) this.stepSlide();
      if (!done && !me.dead) this.stepHeadway();
      if (!this.buzzed && course.id === TRACKS[0]!.id && me.distance > 190) {
        this.buzzed = true;
        this.eagle.pass(me);
        this.audio.screech();
      }
      this.stepPeak();
      for (const e of this.routes.step(me)) this.reactRoute(e);
      const zone = zoneAt(me.distance);
      if (zone !== this.zone) {
        this.zone = zone;
        this.events.emit('rating', { title: zoneOf(zone).name, detail: '+1,000', level: 4 });
        me.points += 1000;
      }
    }
    if (course.hunt && !done) this.stepHunt();
    // Even with nobody to race there may be somebody watching.
    if (this.online?.racing) this.online.report(STEP, me, this.steer);
    this.stepRivals();
    if (isRace()) this.stepLine();
  }

  /** The eagle at a chasm. */
  private reactTalon(e: TalonEvent) {
    const me = this.skier;
    const phone = this.mode === 'phone';
    switch (e.type) {
      case 'call':
        if (!this.eagle.offer(me, e.arrive)) {
          // Busy with someone else. The bridge it is.
          this.talons.cancel();
          break;
        }
        this.audio.screech();
        this.events.emit('rating', { title: 'The eagle comes down', detail: phone ? 'Tap jump at the edge to grab on' : 'Jump at the edge to grab its talons', level: 2 });
        break;
      case 'reach':
        this.audio.coin(6);
        buzz(this.mode, 'light');
        this.events.emit('rating', { title: 'Grab!', detail: '', level: 3, tone: 'huge' });
        break;
      case 'grab': {
        this.eagle.tow();
        this.audio.screech();
        this.audio.boost(e.perfect ? 1 : 0.6);
        buzz(this.mode, 'heavy');
        this.hitStop = 0.05;
        this.relish = e.perfect ? 0.7 : 0.45;
        this.shake = Math.max(this.shake, 0.35);
        this.flash = Math.max(this.flash, e.perfect ? 0.25 : 0.12);
        this.puffAtFeet(40, 9);
        this.events.emit('rating', { title: e.perfect ? 'Perfect grab' : 'Talon grab', detail: phone ? 'Tap again to let go' : 'Jump again to let go', level: 3, tone: e.perfect ? 'perfect' : 'insane' });
        break;
      }
      case 'miss':
        this.eagle.away(me.speed);
        if (!me.dead) this.events.emit('rating', { title: 'Missed the talons', detail: 'Take the bridge', level: -1, tone: 'sloppy' });
        break;
      case 'letGo':
        this.eagle.away(me.speed);
        this.audio.whoosh(0, 1);
        if (e.early) this.events.emit('rating', { title: 'Let go', detail: '', level: 1 });
        break;
      case 'over':
        this.audio.rating(3);
        this.audio.boost(1);
        buzz(this.mode, 'medium');
        this.flash = Math.max(this.flash, 0.15);
        this.events.emit('rating', { title: e.perfect ? 'Talonfall' : 'Over the chasm', detail: `+${e.points.toLocaleString()}`, level: 3, tone: e.perfect ? 'perfect' : 'insane' });
        this.shoutNear('trick');
        break;
    }
  }

  /** A hidden lane: pointed out, smashed into, bounced off, ridden or missed. */
  private reactRoute(e: RouteEvent) {
    const me = this.skier;
    const info = ROUTE_INFO[e.route.kind];
    if (e.type === 'hint') {
      this.events.emit('rating', { title: info.hint, detail: e.route.kind === 'cave' ? `${info.how}, or hold ${this.diveKey}` : info.how, level: 1 });
    } else if (e.type === 'smash') {
      if (me.ramming) for (const ev of me.ramThrough()) this.react(ev);
      const s = e.route.curtain + 0.6;
      const x = laneX(e.route, s);
      const at = new THREE.Vector3(x, me.y + 2, -s);
      this.world.smash(e.route.id);
      this.debris.burst(at, new THREE.Vector3(me.vx * 0.6, 5, me.vz * 0.6), [0xbfeaff, 0x9fd8ff, 0x3d7bff, 0xffffff], 40);
      this.powder.burst(at, 30, 10, 1.1, new THREE.Vector3(me.vx * 0.5, 3, me.vz * 0.5));
      this.audio.smash();
      buzz(this.mode, 'heavy');
      this.shake = Math.max(this.shake, 0.45);
      this.events.emit('rating', { title: 'Smashed through', detail: '', level: 1, tone: 'huge' });
      this.shoutNear('smash');
    } else if (e.type === 'bounce') {
      this.audio.knock();
      buzz(this.mode, 'heavy');
      this.shake = Math.max(this.shake, 0.5);
      this.events.emit('rating', { title: 'Too slow', detail: 'Carry more speed into the ice', level: -1, tone: 'sloppy' });
    } else if (e.type === 'taken') {
      me.points += e.points;
      me.surge(6 + 2 * Math.min(3, e.streak));
      me.addRage(0.2);
      this.audio.boost(1);
      this.audio.rating(3);
      buzz(this.mode, 'light');
      this.events.emit('rating', {
        title: info.name,
        detail: e.streak > 1 ? `+${e.points.toLocaleString()}  Line x${e.streak}` : `+${e.points.toLocaleString()}`,
        level: 3,
        tone: e.streak > 2 ? 'perfect' : 'insane',
      });
    }
  }

  /** Wedged somewhere for a few seconds: put them back on the run. */
  private stepHeadway() {
    const me = this.skier;
    const h = this.headway;
    if (me.distance > h.best + 5) {
      h.best = me.distance;
      h.since = 0;
    } else if ((h.since += STEP) > 3.5) {
      h.since = 0;
      me.getUp(12);
      this.chaseYaw = me.yaw;
      this.trails[0]!.clear();
    }
  }

  /** The surprise: a mountain breaks through the run ahead. Go over it or round it. */
  private stepPeak() {
    const s = this.skier.distance;
    const peak = peakNear(s, PEAK_WARNING);
    if (!peak) return;
    const was = risen.get(peak.s) ?? 0;
    if (was >= 1 || (was === 0 && s > peak.s - PEAK_RUN - 40)) return;
    if (was === 0) {
      this.audio.avalancheImpact();
      this.shake = 0.9;
      this.events.emit('rating', { title: 'The mountain wakes', detail: 'Over it or around it', level: 4 });
    }
    risen.set(peak.s, Math.min(1, was + STEP / 1.3));
    this.shake = Math.max(this.shake, 0.3);
    if (Math.random() < 0.3) {
      const ds = Math.random() * PEAK_RUN;
      const x = peak.x + (Math.random() - 0.5) * 18;
      const at = new THREE.Vector3(x, surfaceHeight(x, -(peak.s - ds)), -(peak.s - ds));
      this.powder.burst(at, 8, 9, 1.8, new THREE.Vector3(0, 7, 0));
    }
  }

  private stepFocus(dt: number) {
    const wants = this.buttons.has('focus') || this.keys.has('KeyF');
    const can = this.state === 'playing' && !this.skier.dead && this.countdown <= 0 && this.sinceFinish < 0;
    // Run dry and it needs a moment before it starts again.
    this.focusing = wants && can && this.focus > (this.focusing ? 0 : 0.2);
    if (this.state !== 'playing') return;
    this.focus = THREE.MathUtils.clamp(this.focus + (this.focusing ? -dt / FOCUS_TIME : dt / FOCUS_REFILL), 0, 1);
  }

  /** Eagle chase: keep it in the sky behind you and send it down, more and more often. */
  private stepHunt() {
    const me = this.skier;
    if (this.hunt.caught) return;
    // A truce at the chasms: it carries you over the one it would have dropped you into.
    if (this.talons.busy || this.eagle.offering || this.eagle.towing) return;
    if (this.eagle.idle) this.eagle.stalk(me);
    if (!this.hunt.step(STEP, me, this.eagle, Math.min(1, me.distance / course.length))) return;
    this.audio.screech();
    this.shake = Math.max(this.shake, 0.2);
    buzz(this.mode, 'light');
    this.events.emit('rating', { title: 'Eagle', detail: this.hunt.dodged < 2 ? 'Carve out of the ring' : '', level: 2 });
    this.shoutNear('eagle');
  }

  /** Eagle chase: the talons reach the snow. Hand back who they caught, if anyone. */
  private strikeAt(at: THREE.Vector3): Skier | null {
    if (!course.hunt || this.state !== 'playing' || this.sinceFinish >= 0 || this.rewinding) return null;
    const me = this.skier;
    const strike = this.hunt.judge(me, at);
    if (strike.caught) {
      this.finishTimes[this.rivals.length] = this.runTime;
      if (me.dead) {
        this.crashReason = 'eagle';
        this.crashTimer = 0;
      } else this.react(me.kill('eagle'));
      this.hitStop = 0.1;
      this.shake = 1;
      this.flash = 0.5;
      this.events.emit('rating', { title: 'Taken', detail: `${this.hunt.dodged} dives dodged`, level: -1, tone: 'sloppy' });
      this.shoutNear('taken', true);
      return this.models[0]!;
    }
    const points = strike.close ? 600 : 250;
    me.points += points;
    this.powder.burst(at, 40, 10, 1.2, new THREE.Vector3(0, 6, -8));
    this.shake = Math.max(this.shake, strike.close ? 0.5 : 0.3);
    this.audio.whoosh(0, strike.close ? 1 : 0.6);
    if (strike.close) buzz(this.mode, 'light');
    this.events.emit('rating', { title: strike.close ? 'Feathers!' : 'Dodged', detail: `+${points}`, level: strike.close ? 3 : 1, tone: strike.close ? 'insane' : 'nice' });
    if (strike.close) this.shoutNear('feathers');
    return null;
  }

  private placeEagle(dt: number) {
    // Paused means paused, for the eagle too.
    if (this.state === 'paused') dt = 0;
    const p = this.skier;
    const race = isRace();
    const near = race && p.distance > course.length - 420;
    if (near) {
      const x = trackCenter(course.length);
      this.arch.set(x, rimHeight(x, -course.length) + 9, -course.length);
    }
    const c = this.ceremony;
    if (c) return this.eagle.update(dt, this.time, { x: c.base.x, y: c.base.y + 2.7, z: c.base.z - 4, speed: 0 }, null, true);
    this.eagle.update(dt, this.time, p, near ? this.arch : null, race && this.sinceFinish >= 0);
  }

  /** The kick button went down. What it does depends on how long it stays down. 0 picks a side. */
  private strikeDown(side: number) {
    const me = this.skier;
    if (this.state !== 'playing' || me.dead || this.countdown > 0 || this.sinceFinish >= 0 || this.grip.side || this.shove.t < SHOVE_WAIT) return;
    this.grip = { side: side || this.nearSide(), held: 0, target: -1, pull: 0 };
  }

  private strikeUp(side: number) {
    const g = this.grip;
    if (!g.side || (side && side !== g.side)) return;
    const tap = g.held < TAP;
    const way = g.side;
    this.letGo();
    if (tap) this.swing(way);
  }

  private letGo() {
    const r = this.rivals[this.grip.target];
    if (r) r.tug = 0;
    this.grip.side = 0;
    this.grip.target = -1;
  }

  /** Reach, take hold, haul, and off they come. */
  private stepGrip() {
    const g = this.grip;
    const me = this.skier;
    if (!g.side) return;
    if (me.dead) return this.letGo();
    g.held += STEP;
    if (g.held < TAP) return;
    if (g.target < 0) {
      const off = (r: Rival) => (r.skier.x - me.x) * g.side;
      const found = this.rivals
        .filter((r) => !r.skier.dead && Math.abs(r.skier.distance - me.distance) < 6 && Math.abs(r.skier.y - me.y) < 3 && off(r) > -0.6 && off(r) < GRAB_REACH)
        .sort((a, b) => off(a) - off(b))[0];
      if (!found) return;
      g.target = this.rivals.indexOf(found);
      g.pull = 0;
      this.audio.touch(12);
      buzz(this.mode, 'medium');
      return;
    }
    const r = this.rivals[g.target]!;
    const s = r.skier;
    if (s.dead || Math.abs(s.distance - me.distance) > 9) return this.letGo();
    g.pull += STEP;
    // Dragged in close and carried along at your speed.
    const pull = (d: number, most: number) => THREE.MathUtils.clamp(d * 7, -most, most);
    s.vx = me.vx + pull(me.x + g.side * 1.25 - s.x, 14);
    s.vz = me.vz + pull(me.z - 0.2 - s.z, 16);
    if (!s.grounded) s.vy = me.vy + pull(me.y - s.y, 12);
    r.tug = -g.side * Math.min(1, g.pull / 0.2);
    this.shake = Math.max(this.shake, 0.16);
    if (g.pull < PULL_TIME) return;
    const { target, side } = g;
    this.letGo();
    this.knock(target, side, PULL_POINTS, true);
    me.push(8);
    me.boost = Math.max(me.boost, 0.8);
  }

  /** Which side the nearest rival is on. */
  private nearSide(): number {
    const me = this.skier;
    const near = this.rivals
      .filter((r) => !r.skier.dead && Math.abs(r.skier.distance - me.distance) < 6)
      .sort((a, b) => Math.abs(a.skier.x - me.x) - Math.abs(b.skier.x - me.x))[0];
    return near ? Math.sign(near.skier.x - me.x) || 1 : this.steer < 0 ? -1 : 1;
  }

  /** Put a boot out sideways. */
  private swing(side: number) {
    const me = this.skier;
    if (this.state !== 'playing' || me.dead || this.countdown > 0 || this.sinceFinish >= 0 || this.shove.t < SHOVE_WAIT) return;
    this.shove = { side, t: 0, landed: false };
    // The lunge carries you across as well.
    me.vx += side * 7;
    this.audio.swing(side);
    buzz(this.mode, 'light');
  }

  /** 0..1..0 over a shove, snapping out fast and easing home. */
  private reachOf(t: number): number {
    const k = t / SHOVE_TIME;
    return k >= 1 ? 0 : k < 0.28 ? Math.sin((k / 0.28) * Math.PI * 0.5) : Math.cos(((k - 0.28) / 0.72) * Math.PI * 0.5);
  }

  /** A landed trick hits like a dropped piano: the ground jumps, the snow goes up in a ring and you are fired away from it. */
  private stomp(tier: number, linked: number) {
    const me = this.skier;
    const k = Math.min(1, 0.45 + tier * 0.15 + linked * 0.12);
    this.audio.stomp(k);
    this.punch = Math.max(this.punch, 12 + 10 * k);
    this.shake = Math.max(this.shake, 0.25 + 0.4 * k);
    this.flash = Math.max(this.flash, 0.12 + 0.16 * k);
    this.hitStop = Math.max(this.hitStop, 0.07 + 0.05 * k);
    this.dipVel -= 3 * k;
    const speed = 9 + 8 * k;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const out = speed * (0.8 + Math.random() * 0.4);
      this.powder.spawn(me.x, me.y + 0.25, me.z, me.vx * 0.75 + Math.cos(a) * out, 2 + Math.random() * 4, me.vz * 0.75 + Math.sin(a) * out, 0.3 + Math.random() * 0.35, 0.8 + Math.random() * 0.5, 0.9, 2.6, 1.6);
    }
    buzz(this.mode, 'heavy');
  }

  /** Send a rival flying. They get up, but the time is gone. */
  private knock(index: number, side: number, points: number, pulled = false) {
    const r = this.rivals[index]!;
    const s = r.skier;
    const model = this.models[index + 1]!;
    // A real person: their own game decides what it does to them.
    if (this.racingOnline) this.online!.hit(index, side);
    else if (pulled) {
      // Torn off backwards while their skis or sledge run on without them.
      const on = new THREE.Vector3(s.vx - side, 0, s.vz);
      const body = new THREE.Vector3(s.vx * 0.3 + side * 3, 8, s.vz * 0.3);
      s.kill('rock');
      model.launch(body, new THREE.Vector3(10, Math.random() * 6 - 3, Math.random() * 6 - 3), STEP, on);
      const taken = this.eagle.fetch(model, 'rival', 0.5, 0.9);
      r.respawn = taken ? 6 : 3;
      r.lost += taken ? PULL_COST : PULL_COST / 2;
      if (taken && this.lookLessons > 0) {
        this.lookLessons--;
        this.hint = null;
        this.hints.unshift('look');
      }
    } else {
      s.vx += side * 12;
      s.kill('rock');
      r.lost += KNOCK_COST;
      this.throwSkier(model, s, 'rock');
    }
    if (r.spec.habit === 'grudge') r.grudge = 25;
    const won = points * this.skier.combo;
    this.skier.points += won;
    this.skier.addRage(0.15);
    this.shout(index, 'kicked', true);
    this.jobs.add('knock');
    this.audio.knock();
    buzz(this.mode, 'heavy');
    const at = new THREE.Vector3(r.skier.x, r.skier.y + 0.9, r.skier.z);
    const carry = new THREE.Vector3(r.skier.vx * 0.8, 5, r.skier.vz * 0.8);
    this.debris.burst(at, carry, [r.spec.outfit.jacket, r.spec.outfit.trim, 0xf4f8ff], 26);
    this.powder.burst(at, 46, 12, 0.9, carry.multiplyScalar(0.6));
    this.shock.fire(at, 0, 7, 0xffffff);
    this.hitStop = 0.09;
    this.relish = 0.32;
    this.punch = Math.max(this.punch, 10);
    this.shake = Math.max(this.shake, 0.55);
    this.events.emit('rating', { title: pulled ? `${r.spec.name} pulled off` : `${r.spec.name} down`, detail: isRace() ? '' : `+${won.toLocaleString()}`, level: 2 });
  }

  /** Stamp times as skiers cross the finish. */
  private stepLine() {
    this.rivals.forEach((r, i) => {
      if (this.racingOnline) this.finishTimes[i] = this.online!.timeOf(i);
      else if (this.finishTimes[i] === null && r.skier.distance >= course.length) this.finishTimes[i] = this.runTime;
    });
    if (this.watching === null && this.sinceFinish < 0 && !this.skier.dead && this.skier.distance >= course.length) {
      if (this.racingOnline) this.runTime = this.online!.clock;
      if (this.online?.racing) this.online.done(this.runTime);
      const place = 1 + this.finishTimes.slice(0, this.rivals.length).filter((x) => x !== null).length;
      this.finishTimes[this.rivals.length] = this.runTime;
      this.sinceFinish = 0;
      // How big the celebration is: the medal if this track has them, otherwise the place.
      const times = medalTimes(trackById(course.id) ?? null);
      this.cheerTier = times ? tierFor(times, this.runTime) : place <= 3 && !course.flying ? 4 - place : 0;
      this.hitStop = 0.12;
      this.relish = 0.9;
      this.punch = 16;
      this.flash = 0.35;
      buzz(this.mode, 'success');
      if (place <= 3) {
        const me = this.skier;
        for (const side of [-1, 1]) {
          const at = new THREE.Vector3(me.x + side * 5, me.y + 3, me.z - 7);
          this.debris.burst(at, new THREE.Vector3(me.vx * 0.9 - side * 4, 9, me.vz * 0.9), [0xffd23f, 0xff3d4f, 0x18a6e8, 0x3fe08c, 0xffffff], 45);
        }
      }
      this.audio.escaped();
      this.events.emit('rating', { title: course.flying ? 'Touchdown' : ['1st', '2nd', '3rd', '4th'][place - 1]!, detail: course.flying ? `${this.skier.ringsTaken} rings` : place <= 3 ? 'Podium' : 'Finished', level: 4 });
      this.finishChat(place);
    }
  }

  /** Where the steering thumb is, for the on-screen stick. */
  private stick(): Tick['stick'] {
    if (this.mode !== 'phone' || !this.pointer) return null;
    const box = this.container.getBoundingClientRect();
    return { x: this.pointer.x - box.left, y: this.pointer.y - box.top, dx: this.drag.x * DRAG_RANGE };
  }

  /** Seconds to the racer in front, or the lead over the one behind when in front. */
  private gap(): Tick['gap'] {
    const me = this.skier.distance;
    const pace = Math.max(18, this.skier.speed);
    const others = this.rivals.filter((r) => !r.away).map((r) => ({ name: r.spec.name, by: r.skier.distance - me }));
    const ahead = others.filter((o) => o.by > 0).sort((a, b) => a.by - b.by)[0];
    const near = ahead ?? others.sort((a, b) => b.by - a.by)[0];
    if (!near) return null;
    return { name: near.name, seconds: near.by / pace };
  }

  /** In a race you get straight back up. The time lost is the punishment. */
  private getUp() {
    const me = this.skier;
    // With the avalanche coming, being set down next to it would be no rescue at all.
    const room = Math.max(3, course.length - me.distance - 80);
    // However far the mountain threw you down the hill, you keep.
    const flown = Math.max(8, Math.min(150, -this.models[0]!.centre.z - me.distance));
    me.getUp(Math.min(room, this.slide.active ? Math.max(FAR_AHEAD, flown) : flown));
    this.talons.recover(me.distance);
    this.eagle.release(me.speed);
    this.slide.fallBack(me.distance);
    this.models[0]!.reset();
    this.models[0]!.play('rise');
    this.trails[0]!.clear();
    this.crashTimer = this.steer = this.dip = this.dipVel = 0;
    this.chaseYaw = me.yaw;
    this.releaseInput();
  }

  /** Show the next lesson when it matters, and keep it up until the player has done it. */
  private stepHint() {
    const me = this.skier;
    const high = !!course.flying && this.runTime < 7 && !me.chute;
    if (high) {
      this.hint = 'fly';
      this.hintFor = 0;
      return;
    }
    if (this.hint === 'fly') this.hint = null;
    if (course.flying) return;
    const next = this.hints[0];
    if (!next) return;
    const ramp = nextRamp(me.distance);
    const ready = {
      ghost: true,
      rival: true,
      hex: true,
      fly: false,
      steer: true,
      jump: me.grounded && !!ramp && ramp.lip - me.distance < 60,
      rocket: !me.grounded && me.clearance > 2 && me.rocketWait <= 0,
      trick: !me.grounded && me.clearance > 2.5 && me.airTime > 0.2,
      look: this.eagle.hunting,
      drift: me.distance > 330 && me.grounded,
      hit: this.rivals.some((r) => !r.skier.dead && Math.abs(r.skier.distance - me.distance) < 12 && Math.abs(r.skier.x - me.x) < 9),
    }[next];
    if (!this.hint) {
      if (!ready) return;
      this.hint = next;
      this.hintFor = 0;
    }
    this.hintFor += STEP;
    const done = {
      fly: true,
      ghost: this.hintFor > 3.2,
      rival: this.hintFor > 3.2,
      hex: this.hintFor > 3.2,
      steer: this.hintFor > 1.2 && Math.abs(this.steer) > 0.4,
      jump: !me.grounded,
      rocket: me.rocketWait > 0,
      trick: me.move !== null,
      look: !this.eagle.hunting || (this.lookingBack && this.hintFor > 0.8),
      drift: me.drifting && me.charge > 0.3,
      hit: this.rivals.some((r) => r.lost > 0),
    }[next];
    // Landed without using it: offer it again on the next jump.
    if ((next === 'rocket' || next === 'trick') && me.grounded && !done) this.hint = null;
    else if (done || this.hintFor > 9) {
      this.hint = null;
      this.hints.shift();
    }
  }

  private stepSlide() {
    const me = this.skier;
    const surfing = me.surf > 0;
    // You feel it before you see it.
    const omen = this.slide.omen(me.distance);
    if (omen > 0) this.shake = Math.max(this.shake, omen * omen * 0.16);
    const event = this.slide.step(STEP, me.distance, me.grounded ? 0 : me.clearance, surfing);
    me.crestReady = this.slide.under && this.slide.distance > me.distance + 4;
    if (event === 'start') {
      // One look back at what is coming.
      this.cinematic = this.slide.wave > 0 ? 0 : 1.25;
      buzz(this.mode, 'heavy');
      this.shake = 0.6;
      this.audio.avalancheStart();
      this.shoutNear('avalanche');
      this.events.emit('rating', { title: 'Avalanche', detail: this.slide.wave === 0 ? 'Stay ahead of it' : 'Faster this time', level: 4 });
    } else if (event === 'impact') {
      this.shake = 0.9;
      this.flash = 0.25;
      this.audio.avalancheImpact();
    } else if (event === 'escaped') {
      this.shoutNear('escaped');
      me.points += 2000;
      me.addRage(0.5);
      this.shake = 0.8;
      this.audio.escaped();
      this.events.emit('rating', { title: 'Escaped', detail: '+2,000', level: 4 });
    }
    this.stepBurial();
  }

  /**
   * The snow is a current, not a wall. The edge of it grabs, drags you along at its own speed and spits you
   * back toward the open run. Stay in, or go in deep, and it takes you.
   */
  private stepBurial() {
    const me = this.skier;
    const middle = trackCenter(me.distance);
    const off = me.x - middle;
    const top = me.grounded ? 0 : me.clearance;
    const depth = this.slide.under || me.cable || me.surf > 0 || top > 11 ? 0 : this.slide.depthAt(me.distance, off);
    if (depth <= 0) {
      this.buried = Math.max(0, this.buried - STEP * 1.5);
      return;
    }
    const grip = Math.min(1, depth / 5);
    const flow = this.slide.speed + 4;
    // Dragged toward the speed of the current, and lifted and turned over by it.
    const pull = 1 - Math.exp(-STEP * 3.2 * grip);
    me.vz += (-flow - me.vz) * pull;
    me.vx *= 1 - pull;
    const out = -Math.sign(off || 1);
    if (Math.abs(off) > 9) me.x += out * (5 + 9 * grip) * STEP;
    me.boost = me.overdrive = 0;
    this.buried += STEP * (0.6 + grip);
    this.shake = Math.max(this.shake, 0.25 + 0.5 * grip);
    if (Math.random() < 0.5) {
      const at = new THREE.Vector3(me.x - out * 1.5, me.y + Math.random() * 1.6, me.z + 1);
      this.powder.burst(at, 4, 6, 1.1, new THREE.Vector3(me.vx + out * 6, 4, me.vz * 1.05));
    }
    if (this.buried > 1.15 || depth > 13) {
      this.buried = 0;
      this.react(me.kill('avalanche'));
    }
  }

  private stepRivals() {
    const me = this.skier;
    this.shove.t += STEP;
    this.stepGrip();
    const track = trackById(course.id);
    // Race rivals ski to the clock; on the endless run they keep you company and the avalanche takes them too.
    const front = this.slide.active && !this.slide.under ? this.slide.distance : -Infinity;
    let drafting = false;
    this.rivals.forEach((r, i) => {
      const model = this.models[i + 1]!;
      const { habit } = r.spec;
      // An angry one steers for wherever you are.
      r.hunt = r.grudge > 0 && !me.dead && Math.abs(r.skier.distance - me.distance) < 45 ? me.x : null;
      const alive = !r.skier.dead;
      if (r.away) return;
      if (this.racingOnline) {
        const down = this.online!.place(i, r, STEP);
        if (down && alive) {
          this.throwSkier(model, r.skier, 'tree');
          r.skier.dead = true;
        } else if (!down) r.skier.dead = false;
        if (this.watching !== null) {
          if (r.skier.dead) model.stepRagdoll(STEP);
          else if (model.ragdoll) model.reset();
          return;
        }
      } else r.step(STEP, me.distance, me.speed, front, track ? paceDistance(Math.max(0, this.runTime - r.lost), track.pace[i]! * PACE_SCALE * this.ease, track.length) : null);
      if (alive && r.skier.dead && !this.racingOnline) {
        this.throwSkier(model, r.skier, 'tree');
        if (Math.abs(r.skier.distance - me.distance) < 60) this.shout(i, 'theyFell');
      }
      else if (r.skier.dead) model.stepRagdoll(STEP);
      else if (model.ragdoll) {
        model.reset();
        model.play('rise');
        this.trails[i + 1]!.clear();
      }
      if (me.dead || r.skier.dead || this.grip.target === i) return;
      const gap = r.skier.distance - me.distance;

      // Clear of them by a ski length either way, so jostling does not farm points.
      if (r.wasAhead && gap < -2) {
        r.wasAhead = false;
        if (r.passCooldown <= 0) {
          r.passCooldown = 5;
          this.shout(i, 'passed');
          me.points += PASS_POINTS * me.combo;
          me.addRage(0.12);
          this.audio.overtake();
          this.punch = Math.max(this.punch, 7);
          buzz(this.mode, 'medium');
        }
      } else if (!r.wasAhead && gap > 2) {
        r.wasAhead = true;
        this.shout(i, 'passing');
      }

      // Tucked in behind somebody, they break the wind for you. Hold it, then swing out and fly past.
      if (gap > 2.5 && gap < 24 && Math.abs(r.skier.x - me.x) < 2.2 && me.grounded && me.speed > 22) drafting = true;

      const dx = r.skier.x - me.x;
      const side = dx >= 0 ? 1 : -1;
      const real = this.racingOnline;
      const level = Math.abs(r.skier.y - me.y) < 2.2;
      const s = this.shove;
      r.swing = r.swingWait > SWING_REST ? side * -this.reachOf(SWING_WAIT - r.swingWait) : 0;
      r.swingWait = Math.max(0, r.swingWait - STEP);

      // Your boot finds them. It pays in speed, so going after people is never a waste.
      if (s.side && !s.landed && s.t < SHOVE_TIME * 0.75 && level && Math.abs(gap) < 3.4 && dx * s.side > -0.5 && dx * s.side < SHOVE_REACH) {
        s.landed = true;
        this.knock(i, s.side, HIT_POINTS);
        me.push(6);
        me.boost = Math.max(me.boost, 0.6);
        return;
      }

      // Stay beside them too long and they swing first.
      const close = level && Math.abs(gap) < 2.6 && Math.abs(dx) < 2.6 && me.grounded && me.grace <= 0 && !real && course.id !== TRACKS[0]!.id;
      r.beside = close ? r.beside + STEP : Math.max(0, r.beside - STEP * 2);
      const temper = habit === 'shover' ? 0.35 : r.grudge > 0 ? 0.15 : 0.7;
      if (r.beside > temper && r.swingWait <= 0) {
        r.swingWait = habit === 'shover' ? SWING_WAIT * 0.7 : SWING_WAIT;
        r.grudge = 0;
        r.beside = 0;
        me.vx -= side * 9;
        me.push(-me.speed * 0.07);
        this.shake = Math.max(this.shake, 0.4);
        this.dipVel -= 2;
        this.audio.swing(-side);
        this.audio.touch(16);
        this.puffAtFeet(20, 7);
        buzz(this.mode, 'medium');
      }

      if (Math.abs(gap) < 2.1 && Math.abs(dx) < 1.1 && level) {
        this.shake = Math.max(this.shake, 0.14);
        if (me.rageTime > 0) {
          this.knock(i, side, HIT_POINTS + 100);
          return;
        }
        me.vx -= side * 4;
        r.skier.vx += side * 4;
        r.skier.x = me.x + side * 1.1;
        this.audio.touch(5);
      }
    });
    if (drafting) {
      this.draft = Math.min(1, this.draft + STEP / 1.1);
      me.push(5 * STEP);
    } else if (this.draft > 0.45 && me.grounded && !me.dead) {
      me.push(4 + 5 * this.draft);
      me.boost = Math.max(me.boost, 0.8 * this.draft);
      me.overdrive = Math.max(me.overdrive, 1.2 * this.draft);
      me.addRage(0.08);
      this.draft = 0;
      this.audio.boost(0.8);
      this.punch = Math.max(this.punch, 12);
      this.events.emit('rating', { title: 'Slingshot', detail: '', level: 1, tone: 'huge' });
      this.shoutNear('slingshot');
      this.jobs.add('slingshot');
    } else this.draft = Math.max(0, this.draft - STEP * 2);
  }

  // --- Crashes and events ----------------------------------------------------

  /** Hand a skier over to the ragdoll with a launch that fits how they crashed. */
  private throwSkier(model: Skier, p: SkiPhysics, reason: CrashReason) {
    const v = new THREE.Vector3(p.vx, p.vy, p.vz);
    const spin = new THREE.Vector3();
    const r = () => Math.random() - 0.5;
    const fast = Math.min(1, p.speed / 50);
    if (reason === 'landing') {
      v.multiplyScalar(1.15).add(new THREE.Vector3(r() * 9, 12 + fast * 13, 0));
      spin.set(-9 - fast * 6, r() * 8, r() * 8);
    } else if (reason === 'avalanche') {
      v.multiplyScalar(0.9).add(new THREE.Vector3(r() * 12, 13, -14));
      spin.set(-11, r() * 12, r() * 12);
    } else if (reason === 'eagle') {
      // Plucked, not thrown.
      v.multiplyScalar(0.5).add(new THREE.Vector3(0, 5, 0));
      spin.set(-3, r() * 3, r() * 3);
    } else if (reason === 'crevasse') {
      v.multiplyScalar(0.5);
      spin.set(-5, r() * 4, r() * 5);
    } else {
      // Catapulted up and over whatever they hit.
      v.multiplyScalar(1.1).add(new THREE.Vector3(r() * 18, 16 + fast * 17, 0));
      spin.set(-12 - fast * 8, r() * 10, r() * 12);
    }
    model.launch(v, spin, STEP);
  }

  private crash(reason: CrashReason) {
    const me = this.skier;
    this.shoutNear('youFell');
    this.crashReason = reason;
    this.crashTimer = 0;
    this.shake = 0.8;
    this.flash = 0.35;
    this.audio.crash();
    this.pose(0, me, this.steer, 0);
    this.throwSkier(this.models[0]!, me, reason);
    this.crashFrom.set(me.x, me.y, me.z);
    // In the eagle chase it is not here to help: a fall just gives it an opening.
    if (course.hunt) {
      if (reason !== 'eagle') this.hunt.fell();
    } else if (isRace()) this.eagle.fetch(this.models[0]!, 'player', 0.15, 0.6);
    else this.eagle.fetch(this.models[0]!, 'taken', 0.6, 1);
    this.powder.burst(this.crashFrom, 70, 13, 1.1, new THREE.Vector3(me.vx * 0.3, 2, me.vz * 0.3));
  }

  /** A big trick landed: the next letter of T-A-L-O-N lights. Returns true when that spelled the word. */
  private lightLetter(): boolean {
    const me = this.skier;
    if (me.talon || this.letters >= TALON.length || course.flying) return false;
    this.letters++;
    this.audio.letter(this.letters);
    if (this.letters < TALON.length) return false;
    me.talon = true;
    me.rocketWait = 0;
    me.surge(12);
    this.audio.talon();
    this.flash = Math.max(this.flash, 0.5);
    this.shake = Math.max(this.shake, 0.4);
    this.hitStop = Math.max(this.hitStop, 0.08);
    buzz(this.mode, 'heavy');
    this.events.emit('rating', { title: 'T-A-L-O-N', detail: 'Rocket boost for the rest of the run', level: 4, tone: 'insane' });
    return true;
  }

  /** Blow an obstacle apart in the direction of travel. */
  private shatter(o: Obstacle, pieces: number) {
    const me = this.skier;
    const at = new THREE.Vector3(o.x, o.y + 0.6, o.z);
    if (o.type === 'log') at.x = me.x;
    this.shattered.add(o.id);
    const carry = new THREE.Vector3(me.vx, me.vy + 4, me.vz);
    this.world.hide(o.id);
    this.slide.boulders = this.slide.boulders.filter((b) => b.id !== o.id);
    this.debris.burst(at, carry, o.type === 'rock' ? [0x6d7384, 0xf4f8ff] : [0x5a3b26, 0x1d4a48, 0xf4f8ff], pieces);
    this.powder.burst(at, pieces, 11, 1, carry.multiplyScalar(0.5));
  }

  /** First time down the middle of a secret lane in a run: tell them they found it. */
  private spotLane() {
    const me = this.skier;
    if (!isRace() || me.dead) return;
    const lane = inLane(me.x, me.distance, 0.5);
    if (!lane || lane.w < 0.9 || this.lanesFound.has(lane.plan.start)) return;
    this.lanesFound.add(lane.plan.start);
    this.audio.gate(8);
    this.audio.boost(0.6);
    this.flash = Math.max(this.flash, 0.12);
    this.events.emit('rating', { title: 'Secret route', detail: 'Hidden lane found', level: 3, tone: 'insane' });
    this.shoutNear('secret');
    buzz(this.mode, 'medium');
  }

  private smash(o: Obstacle) {
    this.shatter(o, 34);
    this.hitStop = 0.06;
    this.shake = Math.max(this.shake, 0.4);
    this.audio.smash();
  }

  private react(e: SkiEvent) {
    const me = this.skier;
    switch (e.type) {
      case 'land': {
        this.audio.land(e.impact);
        const good = e.quality !== 'sloppy';
        const weight = Math.min(1, e.air / 3);
        this.feet.set(me.x, me.y + 0.3, me.z);
        this.shock.fire(this.feet, me.slopeAngle(), 3 + weight * 8, e.quality === 'perfect' ? 0xffd23f : good ? 0xbfe8ff : 0x7f93b5);
        this.punch = Math.max(this.punch, good ? 4 + weight * 9 : 0);
        buzz(this.mode, weight > 0.5 ? 'heavy' : 'medium');
        this.dipVel -= Math.min(5, 1.5 + e.impact * 0.14);
        // The body acts it out: a stomp for a clean trick, a stumble for a sloppy one, a plain soak otherwise.
        this.models[0]!.play(e.quality === 'sloppy' ? 'sloppy' : e.trick ? 'stomp' : 'land', Math.min(1, 0.45 + weight * 0.7));
        this.shake = Math.max(this.shake, 0.06 + e.impact * 0.007);
        this.puffAtFeet(34 + Math.round(weight * 46), 6 + e.impact * 0.2 + weight * 5);
        if (e.quality === 'sloppy') {
          this.shake = Math.max(this.shake, 0.35);
          this.dipVel -= 4;
          this.audio.rating(-1);
          this.events.emit('rating', { title: any(SLOPPY), detail: e.trick, level: 1, tone: 'sloppy' });
          this.shoutNear('sloppy');
          break;
        }
        if (e.tier === 0 && !e.trick && e.quality !== 'perfect') break;
        this.hitStop = 0.035 + e.tier * 0.025;
        this.flash = Math.max(this.flash, e.quality === 'perfect' ? 0.1 + e.tier * 0.05 : 0);
        if (e.quality === 'perfect') this.jobs.add('perfect');
        if (e.trick) this.jobs.add('trick');
        if (e.trick) this.stomp(e.tier, e.trick.split(' + ').length);
        this.audio.rating(e.tier);
        if (e.tier >= LETTER_TIER && this.lightLetter()) break;
        if (e.trick || e.tier >= 2) this.shoutNear('trick');
        this.events.emit('rating', {
          title: e.trick || (e.quality === 'perfect' && e.tier === 0 ? 'Perfect' : TIERS[e.tier]!),
          detail: (e.trick && e.tier > 0 ? `${e.quality === 'perfect' ? 'Perfect. ' : ''}${TIERS[e.tier]!}  ` : '') + (isRace() ? (e.gain > 1 ? `+${Math.round(e.gain * 3.6)} km/h` : `${e.air.toFixed(1)}s`) : `${e.air.toFixed(1)}s  +${e.points.toLocaleString()}`),
          level: Math.min(2, e.tier + (e.trick ? 1 : 0)),
          tone: e.quality === 'perfect' && e.tier < 2 ? 'perfect' : TONES[e.tier]!,
        });
        break;
      }
      case 'touch':
        this.audio.touch(e.impact);
        this.dipVel -= 1.4;
        this.puffAtFeet(10, 4);
        break;
      case 'jump':
        this.audio.jump();
        this.punch = Math.max(this.punch, 3);
        buzz(this.mode, 'light');
        this.dipVel += 1.5;
        this.puffAtFeet(12, 4);
        break;
      case 'push':
        if (me.heavy || course.flying) break;
        if (me.sled) {
          // Mitts slapped into the snow either side of the runners.
          for (const i of [0, 1] as const) {
            const hand = this.models[0]!.poleTip(i, new THREE.Vector3());
            hand.y = height(hand.x, hand.z) + 0.05;
            this.powder.burst(hand, 10, 2.6, 0.24, new THREE.Vector3(me.vx * 0.5, 1.1, me.vz * 0.5));
          }
          this.audio.touch(3);
          this.dipVel -= 0.5;
          break;
        }
        this.audio.push();
        for (const i of [0, 1] as const) {
          const tip = this.models[0]!.poleTip(i, new THREE.Vector3());
          tip.y = height(tip.x, tip.z) + 0.05;
          this.powder.burst(tip, 18, 4.2, 0.28, new THREE.Vector3(me.vx * 0.5, 1.6, me.vz * 0.5));
        }
        // You feel every stroke.
        this.punch = Math.max(this.punch, 2.5 + this.tempo * 4);
        this.dipVel -= 0.9;
        buzz(this.mode, 'light');
        break;
      case 'board':
        this.jobs.add('cable');
        this.audio.land(16);
        this.audio.gate(5);
        this.hitStop = 0.06;
        this.shake = Math.max(this.shake, 0.4);
        this.punch = Math.max(this.punch, 10);
        this.dipVel -= 4;
        this.trails[0]!.clear();
        this.puffAtFeet(40, 8);
        buzz(this.mode, 'heavy');
        break;
      case 'unboard':
        this.audio.boost(1);
        this.punch = 20;
        this.shake = Math.max(this.shake, 0.35);
        this.puffAtFeet(30, 9);
        buzz(this.mode, 'heavy');
        break;
      case 'rocket':
        this.models[0]!.play('rocket');
        this.audio.rage();
        this.punch = 22;
        this.hitStop = 0.05;
        buzz(this.mode, 'heavy');
        this.shake = Math.max(this.shake, 0.5);
        this.flash = Math.max(this.flash, 0.2);
        this.powder.burst(new THREE.Vector3(me.x, me.y, me.z), 60, 9, 0.5, new THREE.Vector3(me.vx * 0.55, -9, me.vz * 0.55));
        break;
      case 'padBoost': {
        this.models[0]!.play('boost', Math.min(1, 0.5 + e.power * 0.4));
        this.audio.boost(0.7 + e.power * 0.3);
        this.audio.whoosh(0, 0.6);
        this.punch = Math.max(this.punch, 8 + e.power * 6);
        this.flash = Math.max(this.flash, 0.05 * e.power);
        this.shake = Math.max(this.shake, 0.12 * e.power);
        this.powder.burst(new THREE.Vector3(me.x, me.y + 0.2, me.z), Math.round(22 * e.power), 7, 0.4, new THREE.Vector3(me.vx * 0.6, 3, me.vz * 0.6));
        buzz(this.mode, e.power > 1 ? 'heavy' : 'medium');
        break;
      }
      case 'curtain':
        if (e.broke) {
          this.world.hide(`curtain:${e.s}`);
          this.shattered.add(`curtain:${e.s}`);
          this.debris.burst(new THREE.Vector3(me.x, me.y + 1.6, me.z - 1), new THREE.Vector3(me.vx * 0.8, 5, me.vz * 0.8), [0xbfefff, 0x7fe3ff, 0xffffff], 46);
          this.powder.burst(new THREE.Vector3(me.x, me.y + 1, me.z), 30, 9, 0.6, new THREE.Vector3(me.vx * 0.5, 2, me.vz * 0.5));
          this.audio.smash();
          this.hitStop = 0.05;
          this.shake = Math.max(this.shake, 0.45);
          this.flash = Math.max(this.flash, 0.15);
          buzz(this.mode, 'heavy');
        } else {
          this.audio.knock();
          this.shake = Math.max(this.shake, 0.5);
          this.dipVel -= 4;
          this.events.emit('rating', { title: 'Too slow', detail: 'Hit the cracked ice faster', level: 1, tone: 'sloppy' });
          buzz(this.mode, 'heavy');
        }
        break;
      case 'boss':
        if (e.phase === 'takeoff') {
          // Everyone else's clock keeps running online, so the slow motion and the swing are for solo races.
          if (!this.racingOnline && !this.firstPerson) this.bossCam = { left: 2.4, length: 2.4, side: this.steer >= 0 ? 1 : -1 };
          this.audio.dropIn(1);
          this.audio.screech();
          buzz(this.mode, 'medium');
          this.flash = Math.max(this.flash, 0.18);
          this.punch = Math.max(this.punch, 8);
          this.events.emit('rating', { title: 'Boss jump', detail: 'Stick the landing', level: 4, tone: 'insane' });
          break;
        }
        this.bossCam.left = Math.min(this.bossCam.left, 0.12);
        this.shake = Math.max(this.shake, e.clean ? 0.6 : 0.4);
        this.flash = Math.max(this.flash, e.clean ? 0.3 : 0.1);
        this.hitStop = Math.max(this.hitStop, e.clean ? 0.09 : 0.04);
        this.audio.rating(e.clean ? 3 : 1);
        buzz(this.mode, 'heavy');
        this.events.emit('rating', {
          title: e.clean ? 'Boss jump landed' : 'Boss jump, just',
          detail: `${(e.air ?? 0).toFixed(1)}s  +${(e.points ?? 0).toLocaleString()}`,
          level: e.clean ? 4 : 2,
          tone: e.clean ? 'perfect' : 'sloppy',
        });
        if (e.clean) this.shoutNear('trick');
        break;
      case 'iceDive': {
        // The sledge lands a few metres ahead of the rider, so that is where the ice goes.
        const ahead = e.sled ? 3.2 : 0.6;
        const at = new THREE.Vector3(e.x - Math.sin(me.yaw) * ahead, e.y, e.z - Math.cos(me.yaw) * ahead);
        if (e.kind === 'lake') {
          this.holes.punch(at, e.sled ? 2.8 : 2.3, me.yaw);
          this.audio.splash(1);
        }
        at.y += e.kind === 'lake' ? 0.3 : 1.4;
        this.debris.burst(at, new THREE.Vector3(me.vx * 0.5, 6, me.vz * 0.5), [0xbfefff, 0x7fe3ff, 0xffffff, 0x3d7bff], 54);
        this.powder.burst(at, 46, 11, 0.8, new THREE.Vector3(me.vx * 0.4, 5, me.vz * 0.4));
        this.shock.fire(at, me.slopeAngle(), 6, 0x9fdcff);
        this.audio.smash();
        this.hitStop = 0.06;
        this.punch = Math.max(this.punch, 14);
        this.shake = Math.max(this.shake, 0.6);
        this.flash = Math.max(this.flash, 0.18);
        buzz(this.mode, 'heavy');
        this.events.emit('rating', {
          title: e.sled ? 'Sled smash' : e.kind === 'lake' ? 'Ice dive' : 'Ice ram',
          detail: 'Jump to boost up',
          level: 2,
          tone: 'huge',
        });
        break;
      }
      case 'diveOut': {
        const at = new THREE.Vector3(e.x, e.y, e.z);
        this.holes.punch(at, 2.1, me.yaw);
        this.outAt = this.time;
        this.audio.splash(0.7);
        at.y += 0.4;
        this.debris.burst(at, new THREE.Vector3(me.vx * 0.4, 7, me.vz * 0.4), [0xbfefff, 0xffffff, 0x9fd8ff], 34);
        this.powder.burst(at, 40, 9, 0.7, new THREE.Vector3(me.vx * 0.3, 6, me.vz * 0.3));
        this.shake = Math.max(this.shake, 0.4);
        buzz(this.mode, 'medium');
        break;
      }
      case 'diveBoost':
        this.audio.boost(1);
        this.audio.jump();
        this.punch = Math.max(this.punch, 18);
        this.flash = Math.max(this.flash, 0.12);
        this.shake = Math.max(this.shake, 0.45);
        this.feet.set(me.x, me.y, me.z);
        this.shock.fire(this.feet, 0, 5, 0xbfe8ff);
        this.powder.burst(this.feet, 40, 9, 0.6, new THREE.Vector3(me.vx * 0.4, -4, me.vz * 0.4));
        buzz(this.mode, 'heavy');
        this.events.emit('rating', { title: 'Boost up', detail: '', level: 2, tone: 'nice' });
        break;
      case 'ring':
        this.audio.gate(e.count + 2);
        this.audio.boost(0.5);
        this.punch = Math.max(this.punch, 12);
        this.flash = Math.max(this.flash, 0.08);
        this.events.emit('rating', { title: `Ring x${e.count}`, detail: '', level: 1, tone: e.count > 3 ? 'insane' : 'huge' });
        if (e.count >= 3) this.shoutNear('rings');
        buzz(this.mode, 'medium');
        break;
      case 'chute':
        this.audio.land(9);
        this.audio.whoosh(0, 1);
        this.shake = Math.max(this.shake, 0.3);
        this.punch = -6;
        this.dipVel -= 4;
        buzz(this.mode, 'heavy');
        break;
      case 'gust':
        this.audio.whoosh(this.steer, 1);
        this.shake = Math.max(this.shake, 0.7);
        this.puffAtFeet(60, 12);
        this.events.emit('rating', { title: 'The wind got you', detail: 'Fly or fall', level: 2, tone: 'sloppy' });
        break;
      case 'hover':
        this.audio.rage();
        this.shake = Math.max(this.shake, 0.4);
        this.flash = Math.max(this.flash, 0.1);
        this.punch = Math.max(this.punch, 18);
        buzz(this.mode, 'medium');
        break;
      case 'stumble': {
        const o = e.obstacle;
        buzz(this.mode, 'error');
        this.audio.smash();
        this.shake = 0.55;
        this.hitStop = 0.09;
        this.dipVel -= 5;
        this.puffAtFeet(30, 9);
        if (o) {
          this.world.hide(o.id);
          this.slide.boulders = this.slide.boulders.filter((b) => b.id !== o.id);
          this.debris.burst(new THREE.Vector3(o.type === 'log' ? me.x : o.x, o.y + 0.5, o.z), new THREE.Vector3(me.vx, 4, me.vz), [0x5a3b26, 0xf4f8ff], 18);
        }
        break;
      }
      case 'nudge':
        this.audio.whoosh(0, 0.8);
        this.punch = Math.max(this.punch, 6);
        this.shake = Math.max(this.shake, 0.08);
        buzz(this.mode, 'light');
        break;
      case 'wobble':
        // Balance gone: the lifted foot slaps down and the skis shudder for a moment.
        this.shake = Math.max(this.shake, 0.18);
        this.dipVel -= 2.2;
        this.puffAtFeet(18, 5);
        buzz(this.mode, 'medium');
        break;
      case 'drift':
        if (e.power > 0.3) this.models[0]!.play('boost', Math.min(1, e.power));
        this.audio.boost(e.power);
        this.punch = Math.max(this.punch, 6 + 12 * e.power);
        this.flash = Math.max(this.flash, 0.06 * e.power);
        this.shake = Math.max(this.shake, 0.12 + 0.2 * e.power);
        this.puffAtFeet(Math.round(30 + 50 * e.power), 9 + 6 * e.power);
        this.feet.set(me.x, me.y + 0.3, me.z);
        this.shock.fire(this.feet, me.slopeAngle(), 4 + 5 * e.power, 0xff9a2e);
        buzz(this.mode, e.power > 0.6 ? 'heavy' : 'medium');
        break;
      case 'carve':
        this.audio.whoosh(this.steer > 0 ? -0.5 : 0.5, 0.5 + e.power * 0.5);
        // The skis spring out of the turn: a kick in the lens, a thump through the legs, and a fan of snow.
        this.punch = Math.max(this.punch, 3 + 5 * e.power + e.chain * 0.6);
        this.shake = Math.max(this.shake, 0.04 + 0.07 * e.power);
        this.dipVel += 1.6 * e.power;
        this.puffAtFeet(Math.round(20 + 34 * e.power), 6 + 6 * e.power);
        if (e.power > 0.6) buzz(this.mode, 'light');
        break;
      case 'gold': {
        this.jobs.add('gold');
        this.audio.coin(e.chain);
        this.punch = Math.max(this.punch, 1.6);
        if (e.chain % 5 === 0) buzz(this.mode, 'light');
        const at = this.gold.take(e.id);
        if (at) this.powder.burst(at, 3, 2.5, 0.16, new THREE.Vector3(me.vx * 0.9, 1, me.vz * 0.9));
        break;
      }
      case 'trick':
        if (!e.done) {
          // Through your own eyes you ride the trick yourself, so the film camera stays away.
          if (me.move && me.move.points >= CINE_POINTS && this.cine.wait <= 0 && !this.firstPerson) {
            const length = (me.move.time * 0.72) / 0.38;
            this.cine = { left: length, length, side: this.steer >= 0 ? 1 : -1, wait: CINE_WAIT };
          }
          this.audio.whoosh(this.steer * 0.5, 1);
          this.audio.dropIn(me.move ? me.move.points / 600 : 0.5);
          this.punch = Math.max(this.punch, 7);
          this.puffAtFeet(22, 8);
          buzz(this.mode, 'medium');
          break;
        }
        this.audio.trick();
        this.shock.fire(this.models[0]!.centre, me.pitch, 4 + e.count * 1.5, 0xffd23f);
        this.audio.coin(e.count * 3);
        this.punch = Math.max(this.punch, 3 + e.count);
        buzz(this.mode, 'light');
        break;
      case 'close': {
        this.audio.close(e.chain);
        if (e.chain > 1 || e.kind === 'edge') this.audio.boost(0.25 + 0.1 * Math.min(5, e.chain));
        this.punch = Math.max(this.punch, 5 + Math.min(5, e.chain));
        buzz(this.mode, e.kind === 'edge' ? 'medium' : 'light');
        const name = e.kind === 'edge' ? 'Whisker' : e.kind === 'over' ? 'Close shave' : 'Near miss';
        this.near = { text: e.chain > 1 ? `${name} x${Math.min(5, e.chain)}` : name, id: this.near.id + 1, until: this.time + 1.1 };
        break;
      }
      case 'pass':
        this.audio.whoosh(e.dx > 0 ? -0.8 : 0.8, THREE.MathUtils.clamp(1 - (Math.abs(e.dx) - 1) / 7, 0.1, 1));
        break;
      case 'gate':
        this.audio.gate(e.chain);
        this.flash = Math.max(this.flash, 0.08);
        break;
      case 'smash':
        this.smash(e.obstacle);
        break;
      case 'surf':
        this.shake = 0.5;
        this.audio.land(14);
        this.events.emit('rating', { title: 'Riding it', detail: 'Stay on top', level: 4 });
        break;
      case 'surfEnd':
        this.audio.escaped();
        this.events.emit('rating', { title: 'Avalanche surfer', detail: `+${e.points.toLocaleString()}`, level: 3 });
        break;
      case 'crash':
        buzz(this.mode, 'error');
        this.crash(e.reason);
        if (e.reason === 'landing' || e.reason === 'fall') {
          this.events.emit('rating', { title: any(WIPEOUTS), detail: e.reason === 'fall' ? 'Open your wings next time' : 'Trick not finished', level: 2, tone: 'sloppy' });
        }
        // Whatever stopped you goes to pieces, which also keeps it out of the camera.
        if (e.obstacle) this.shatter(e.obstacle, 30);
        break;
    }
  }

  // --- Placement -------------------------------------------------------------

  private pose(index: number, p: SkiPhysics, steer: number, dt: number) {
    const mine = index === 0;
    // Your own body follows the edges, not the stick: it leans as far as the turn really is, a beat behind your thumb.
    if (mine && p.grounded && !p.drifting && !p.braking && (!p.sled || p.sledge)) steer = p.lean;
    const lean = p.grounded ? -steer * Math.min(0.42, p.speed * 0.011) : -steer * 0.15;
    const pitch = mine ? this.viewPitch : p.pitch;
    const cocked = this.grip.side !== 0 && this.grip.held < TAP;
    this.models[index]!.pose(
      {
        position: new THREE.Vector3(p.x, p.y, p.z),
        yaw: p.yaw,
        pitch,
        roll: mine ? this.roll * (this.firstPerson ? 0.5 : 1) : lean,
        steer: p.grounded || p.cable ? steer * (p.drifting ? 1.35 : 1) : steer * 0.4,
        brake: p.braking ? 1 : 0,
        // The knee comes up the moment the button goes down.
        kick: mine ? (cocked ? this.grip.side * 0.3 * Math.min(1, this.grip.held / 0.08) : this.shove.side * this.reachOf(this.shove.t)) : this.rivals[index - 1]!.swing,
        reach: mine && this.grip.side && !cocked ? this.grip.side * Math.min(1, (this.grip.held - TAP) / 0.12) : 0,
        tug: mine ? 0 : this.rivals[index - 1]!.tug,
        air: p.grounded || p.cable ? 0 : 1,
        wings: p.hoverLeft > 0 && !p.dead,
        chute: p.chute && !p.dead,
        hang: !!p.towed && !p.dead,
        tuck: p.grounded && (p.tuck || p.rageTime > 0 || (!mine && p.speed > 34 && Math.abs(steer) < 0.3)) ? 1 : 0,
        // A sledge is paddled off with the hands. Nobody paddles the reindeer.
        pushPhase: p.heavy || course.flying ? -1 : p.pushPhase,
        // Opens out of the pose just before the end, ready to land.
        trick: { ...p.turn, pose: p.move && p.moveAt < 0.8 ? p.move.pose : null },
        speed: p.speed,
        dip: mine ? this.dip : 0,
        load: mine && p.grounded ? p.load : 0,
        unweight: mine && p.grounded ? p.release : 0,
        lift: mine && p.oneSki ? p.lifted : 0,
        shaky: mine ? Math.min(1, p.wobble / 0.55 + (p.oneSki ? Math.max(0, 0.3 - p.balance) * 2 : 0)) : 0,
        heel: p.heel,
        jolt: p.jolt,
        cheer: this.cheerOf(index),
        dive: mine ? this.diveMoves(p) : undefined,
        time: this.time + index * 1.7,
      },
      dt,
    );
  }

  /** Over the line: the medal to celebrate. Rivals celebrate their place. Below 0 still racing. */
  private cheerOf(index: number): number {
    if (index === 0) return this.sinceFinish >= 0 && this.watching === null ? this.cheerTier : -1;
    const at = this.finishTimes[index - 1];
    if (at == null || !isRace()) return -1;
    const place = this.finishTimes.filter((x) => x !== null && x < at).length + 1;
    return Math.max(0, 4 - place);
  }

  /** Where each head-first and ice-dive animation is up to, for the rider rig. */
  private diveMoves(p: SkiPhysics): DiveMoves {
    if (p.dead) return NO_DIVE;
    const air = !p.grounded && !p.cable && !p.plunge;
    const err = air && !p.move ? -p.landingError() : 0;
    const under = p.plunge && p.plunge.kind === 'lake' && !p.plunge.sled;
    const out = this.time - this.outAt;
    return {
      nose: air && p.airTime > 0.3 ? THREE.MathUtils.clamp((err - 0.35) / 0.5, 0, 1) : 0,
      ram: (p.plunge && p.plunge.kind === 'curtain' && !p.plunge.sled) || (air && p.diveHeld && !p.sled) ? 1 : 0,
      under: under ? Math.min(1, p.plunge!.t / p.plunge!.len) : -1,
      out: out < 1 ? out : -1,
      boost: p.boostedAgo,
      thrown: p.thrownAgo,
    };
  }

  private placeGhost(dt: number) {
    const run = this.ghost;
    const at = run && this.ghostLook && isRace() && this.state !== 'ready' && this.intro <= 0 && this.sinceFinish < 0 && this.cine.left <= 0 ? ghostAt(run, this.runTime) : null;
    this.ghostModel.group.visible = !!at;
    if (!at || !run) return;
    const p = this.skier;
    this.ghostModel.setRide(run.ride);
    this.ghostModel.pose(
      {
        position: new THREE.Vector3(at.x, at.y, at.z),
        yaw: at.yaw,
        pitch: at.pitch,
        roll: 0,
        steer: 0,
        brake: 0,
        kick: 0,
        air: at.y > surfaceHeight(at.x, at.z) + 0.5 ? 1 : 0,
        tuck: at.speed > 36 ? 1 : 0,
        pushPhase: -1,
        speed: at.speed,
        dip: 0,
        time: this.time,
      },
      dt,
    );
    // Thin out when it is right on top of you, so it never hides the snow ahead.
    const gap = Math.hypot(at.x - p.x, at.z - p.z);
    this.ghostLook!.opacity = 0.1 + 0.28 * THREE.MathUtils.smoothstep(gap, 1, 5);
  }

  private placeSkiers(dt: number) {
    const p = this.skier;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.viewPitch = p.grounded || p.cable ? this.viewPitch + (p.pitch - this.viewPitch) * ease(14) : p.pitch;
    // Carving, the lean is the edge angle itself: a hard arc at speed lays you right over. Drifting stays a throw of the stick.
    const carving = p.grounded && !p.drifting && !p.braking && !p.sled;
    // On a sledge the camera banks with your weight, a touch past where the runners are.
    const shifting = p.grounded && !p.drifting && !p.braking && p.sledge;
    const lean = carving
      ? -(p.edgeAngle / MAX_EDGE) * Math.min(0.56, p.speed * 0.013)
      : shifting
        ? -(p.lean * 1.15 + p.heel * 0.25) * Math.min(0.44, p.speed * 0.012)
        : p.grounded
        ? -this.steer * Math.min(0.42, p.speed * 0.011) * (p.drifting ? 1.5 : 1)
        : -this.steer * 0.15;
    this.roll += (lean - this.roll) * ease(carving ? 14 : shifting ? 10 : 9);
    // Knees absorb landings like a spring.
    this.dipVel += (-this.dip * 190 - this.dipVel * 17) * dt;
    this.dip = THREE.MathUtils.clamp(this.dip + this.dipVel * dt, -0.55, 0.2);
    // A sledge slamming over a roller: a thud through the seat you hear and feel.
    if (p.sledge && p.grounded && p.jolt > this.jolted + 0.22 && this.state === 'playing') {
      this.audio.touch(5 + p.jolt * 16);
      this.dipVel -= 0.6 + p.jolt * 1.6;
    }
    this.jolted = p.jolt;

    if (this.ceremony) return this.placeCeremony(dt);
    const me = this.models[0]!;
    me.group.visible = this.watching === null && (p.dead || p.grace <= 0 || this.sinceFinish >= 0 || Math.sin(this.time * 45) > -0.4);
    if (!p.dead) {
      this.pose(0, p, this.steer, dt);
      me.setFirstPerson(this.firstPerson && this.cine.left <= 0 && this.state === 'playing' && this.cinematic <= 0 && this.intro <= 0 && this.sinceFinish < 0);
    } else this.thrown = Math.max(this.thrown, me.centre.distanceTo(this.crashFrom));
    this.rivals.forEach((r, i) => {
      const model = this.models[i + 1]!;
      const gap = r.skier.distance - p.distance;
      const racing = this.state === 'playing' && !p.dead;
      // Out of sight up the hill, or a speck down it.
      model.group.visible = !r.away && (!racing || (gap > -110 && gap < 330));
      model.castShadows(!racing || Math.abs(gap) < 42);
      if (r.away) r.skier.z = 400;
      else if (this.state === 'ready' && this.online) {
        r.skier.x = p.x - (i + 1) * this.lineup(this.camera.aspect > 1 ? 6.4 : 9);
        r.skier.z = p.z;
        r.skier.y = surfaceHeight(r.skier.x, r.skier.z);
        r.skier.yaw = 0;
      }
      if (!r.skier.dead && !this.models[i + 1]!.ragdoll) this.pose(i + 1, r.skier, r.steer, dt);
    });
    this.placeGhost(dt);

    this.blobs.forEach((blob, i) => {
      const c = this.models[i]!.centre;
      const ground = groundUnder(c.x, c.z, c.y);
      const up = Math.max(0, c.y - ground - 0.8);
      blob.position.set(c.x + up * 0.3, ground + 0.06, c.z + up * 0.8);
      blob.scale.setScalar(1.5 + up * 0.16);
      blob.rotation.set(-Math.PI / 2 - 0.32, 0, 0);
      (blob.material as THREE.MeshBasicMaterial).opacity = 0.42 / (1 + up * 0.22);
    });

    [p, ...this.rivals.map((r) => r.skier)].forEach((s, i) => {
      const depth = course.flying || s.dead || !s.grounded || s.surf > 0 ? 0 : (s.snow === 'powder' ? 0.6 : s.snow === 'ice' ? 0.15 : 0.35) + Math.min(0.35, Math.abs(i ? this.rivals[i - 1]!.steer : s.lean) * 0.4);
      this.trails[i]!.add(s.x, s.z, s.yaw, depth, s.sled ? 0.24 : s.braking ? 0.46 : 0.15, (x, z) => groundUnder(x, z, s.y) + (deckAt(x, -z) === null ? 0 : 0.07));
    });
  }

  private puffAtFeet(count: number, power: number) {
    const p = this.skier;
    this.powder.burst(new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.9, p.y + 0.1, p.z + Math.cos(p.yaw) * 0.9), count, power, 0.3, new THREE.Vector3(p.vx * 0.6, 0.4, p.vz * 0.6));
  }

  /** Rooster tails. Everyone leaves one, so the racers ahead kick snow back at you. */
  private spray(dt: number) {
    if (this.state !== 'playing' || dt === 0 || this.countdown > 0 || course.flying) return;
    this.hooves();
    [this.skier, ...this.rivals.map((r) => r.skier)].forEach((p, i) => {
      if (p.dead || !p.grounded || p.speed < 6) return;
      if (i && Math.abs(p.distance - this.skier.distance) > 140) return;
      const steer = i ? this.rivals[i - 1]!.steer : p.drifting || p.braking ? this.steer : p.lean;
      const carve = Math.abs(steer);
      if (p.braking) this.plough(p, dt, i ? 0.5 : 1);
      if (p.sledge && !p.braking) return this.runnerSpray(p, dt, i, steer);
      // Powder explodes off the skis; ice gives up a thin hiss of shavings.
      const kind = p.snow === 'powder' ? 1.8 : p.snow === 'ice' ? 0.35 : 1;
      const rate = (p.braking ? 60 : p.drifting ? 340 : 34 + p.speed * 1.2 + carve * 200 + p.carve * 170 + p.skid * 260) * kind * this.powder.density * (i ? 0.5 : 1);
      const n = Math.floor(rate * dt + Math.random());
      for (let k = 0; k < n; k++) {
        // Carving throws a fan off the outside edge; straight running leaves a low cloud.
        const side = carve > 0.25 && Math.random() < 0.8 ? -Math.sign(steer) : Math.random() < 0.5 ? -1 : 1;
        const out = (1 + carve * 7 + p.skid * 6 + (p.braking ? 5 : p.drifting ? 7 : 0)) * Math.random() * side;
        const cos = Math.cos(p.yaw);
        const sin = Math.sin(p.yaw);
        const back = 0.4 + Math.random() * 0.8;
        this.powder.spawn(
          p.x + cos * side * (p.heavy ? 0.38 : 0.22) + sin * back,
          p.y + 0.08,
          p.z - sin * side * (p.heavy ? 0.38 : 0.22) + cos * back,
          p.vx * 0.62 + cos * out,
          p.vy * 0.62 + 1.2 + Math.random() * (1.5 + carve * 6.5 + (p.drifting ? 4 : 0)),
          p.vz * 0.62 - sin * out,
          0.16 + Math.random() * 0.3 + carve * 0.22,
          0.4 + Math.random() * 0.7,
          0.55,
          3.4,
          1.1,
        );
      }
      // The rooster tail: at speed a cloud of powder lifts off the skis and hangs in the air behind you.
      const tail = Math.max(0, p.speed - 22) * (i ? 1.5 : 5) * (1 + p.skid + p.carve) * this.powder.density;
      const m = Math.floor(tail * dt + Math.random());
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      for (let k = 0; k < m; k++) {
        const side = (Math.random() - 0.5) * 0.9;
        const back = 0.6 + Math.random() * 1.2;
        this.powder.spawn(
          p.x + cos * side + sin * back,
          p.y + 0.15 + Math.random() * 0.3,
          p.z - sin * side + cos * back,
          p.vx * 0.38 + (Math.random() - 0.5) * 2.2,
          p.vy * 0.4 + 1.4 + Math.random() * 2.6,
          p.vz * 0.38 + (Math.random() - 0.5) * 2.2,
          0.35 + Math.random() * 0.45,
          0.9 + Math.random() * 1.1,
          0.38,
          4.2,
          2.2,
        );
      }
    });
  }

  /**
   * Two steel runners instead of two skis: thin lines of snow peel off both blades, the outside one throws a sheet in a
   * hard lean, a dug-in heel kicks up a plume, powder billows over the nose and ice gives up a glitter of shavings.
   */
  private runnerSpray(p: SkiPhysics, dt: number, i: number, steer: number) {
    const share = (i ? 0.5 : 1) * this.powder.density;
    const lean = Math.abs(p.lean) > 0.05 ? p.lean : steer * 0.6;
    const hard = Math.min(1, Math.abs(lean));
    const kind = p.snow === 'powder' ? 2.2 : p.snow === 'ice' ? 0.3 : 1;
    const cos = Math.cos(p.yaw);
    const sin = Math.sin(p.yaw);
    // Local x across, z back from the middle of the sledge, to world.
    const at = (lx: number, lz: number, y: number) => [p.x + cos * lx + sin * lz, y, p.z - sin * lx + cos * lz] as const;
    const rate = (18 + p.speed * 0.9 + hard * 150 + p.skid * 240 + (p.drifting ? 300 : 0)) * kind * share;
    const n = Math.floor(rate * dt + Math.random());
    for (let k = 0; k < n; k++) {
      // Leaning, most of it comes off the outside runner.
      const side = hard > 0.2 && Math.random() < 0.75 ? -Math.sign(lean) : Math.random() < 0.5 ? -1 : 1;
      const out = (0.6 + hard * 6 + p.skid * 6 + (p.drifting ? 6 : 0)) * Math.random() * side;
      const [x, y, z] = at(side * 0.29, 0.2 + Math.random() * 0.75, p.y + 0.05);
      this.powder.spawn(
        x,
        y,
        z,
        p.vx * 0.6 + cos * out,
        p.vy * 0.6 + 0.8 + Math.random() * (1.2 + hard * 4.5 + (p.drifting ? 3.5 : 0)) * (p.snow === 'ice' ? 0.4 : 1),
        p.vz * 0.6 - sin * out,
        (p.snow === 'ice' ? 0.07 : 0.13) + Math.random() * 0.22 + hard * 0.15,
        (p.snow === 'ice' ? 0.25 : 0.4) + Math.random() * 0.6,
        p.snow === 'ice' ? 0.85 : 0.55,
        p.snow === 'ice' ? 1.2 : 3.2,
        1.1,
      );
    }
    // The heel: a plume off the inside, chest high in powder, a hiss of chips on ice.
    const heel = Math.abs(p.heel);
    if (heel > 0.08) {
      const s = Math.sign(p.heel);
      const m = Math.floor(260 * heel * kind * share * dt + Math.random());
      for (let k = 0; k < m; k++) {
        const [x, y, z] = at(s * 0.44, -0.28 + Math.random() * 0.3, p.y + 0.06);
        const up = (2 + Math.random() * 4.5) * (p.snow === 'powder' ? 1.5 : p.snow === 'ice' ? 0.35 : 1);
        const out = (1 + Math.random() * 3) * s;
        this.powder.spawn(x, y, z, p.vx * 0.45 + cos * out, p.vy * 0.4 + up, p.vz * 0.45 - sin * out, 0.18 + Math.random() * 0.3, 0.45 + Math.random() * 0.6, 0.6, 3.6, 1.6);
      }
    }
    // Low and wide behind at speed. In powder the nose ploughs a bow wave that rolls back over the rider.
    const tail = Math.max(0, p.speed - 20) * (i ? 1.2 : 4) * (1 + p.skid) * (p.snow === 'powder' ? 2 : p.snow === 'ice' ? 0.2 : 1) * this.powder.density;
    const m = Math.floor(tail * dt + Math.random());
    for (let k = 0; k < m; k++) {
      const bow = p.snow === 'powder' && Math.random() < 0.4;
      const [x, y, z] = bow ? at((Math.random() - 0.5) * 0.7, -0.95, p.y + 0.2) : at((Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 1.2, p.y + 0.1 + Math.random() * 0.2);
      this.powder.spawn(x, y, z, p.vx * (bow ? 0.7 : 0.36) + (Math.random() - 0.5) * 2, p.vy * 0.4 + (bow ? 2.4 : 1) + Math.random() * 1.8, p.vz * (bow ? 0.7 : 0.36) + (Math.random() - 0.5) * 2, 0.3 + Math.random() * 0.4, 0.8 + Math.random(), 0.36, 4, 2.2);
    }
  }

  /** The sleigh team kicks up a spurt of snow from every hoof that comes down, and you hear it land. */
  private hooves() {
    const me = this.skier;
    const steps = this.models[0]!.hoofSteps();
    if (!steps.length || me.dead) return;
    const powder = me.snow === 'powder' ? 1.6 : me.snow === 'ice' ? 0.3 : 1;
    const fast = Math.min(1, me.speed / 30);
    steps.forEach((s, k) => {
      const at = s.at;
      // Thrown up and back off the hoof as it digs in.
      const n = Math.round((3 + 6 * fast) * powder * this.powder.density);
      for (let i = 0; i < n; i++) {
        this.powder.spawn(
          at.x + (Math.random() - 0.5) * 0.12,
          at.y + 0.04,
          at.z + (Math.random() - 0.5) * 0.12,
          me.vx * (0.55 + Math.random() * 0.2) + (Math.random() - 0.5) * 2.5,
          1.2 + Math.random() * (2 + 3 * fast),
          me.vz * (0.55 + Math.random() * 0.2) + (Math.random() - 0.5) * 2.5,
          0.12 + Math.random() * 0.2,
          0.35 + Math.random() * 0.45,
          0.7,
          2.6,
          1.4,
        );
      }
      // A few footfalls a frame at most, or the drumming turns to mush.
      if (k < 4) this.audio.hoof(me.speed, 0.8);
    });
  }

  /** Braking shoves the mountain aside: a wall of snow off each ski, a heap rolling ahead of the tips, and lumps flying. */
  private plough(p: SkiPhysics, dt: number, share: number) {
    const hard = Math.min(1, p.speed / 34);
    const cos = Math.cos(p.yaw);
    const sin = Math.sin(p.yaw);
    const n = Math.floor((70 + 190 * hard) * this.powder.density * share * dt + Math.random());
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1;
      const heap = Math.random() < 0.28;
      // Along the ski: tips nearly touching, tails out wide.
      const along = heap ? 1.05 + Math.random() * 0.3 : Math.random() * 1.7 - 0.8;
      const wide = side * (heap ? Math.random() * 0.3 : 0.12 + (0.9 - along) * 0.42);
      const out = side * (heap ? 1.5 : 3 + Math.random() * 6.5) * (0.35 + hard);
      const on = (heap ? 1.12 : 0.86) + Math.random() * 0.16;
      this.powder.spawn(
        p.x + cos * wide - sin * along,
        p.y + 0.1,
        p.z - sin * wide - cos * along,
        p.vx * on + cos * out,
        p.vy * on + (heap ? 1 : 2) + Math.random() * 5.5 * hard,
        p.vz * on - sin * out,
        0.28 + Math.random() * 0.4,
        0.4 + Math.random() * 0.5,
        0.95,
        2.4,
        1.2,
      );
    }
    if (share === 1 && Math.random() < dt * 22 * hard) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.feet.set(p.x + cos * side * 0.5 - sin * 0.6, p.y + 0.2, p.z - sin * side * 0.5 - cos * 0.6);
      // Solid little lumps that fly clear of the cloud.
      for (let k = 0; k < 4; k++) {
        const out = side * (3 + Math.random() * 5);
        this.powder.spawn(this.feet.x, this.feet.y, this.feet.z, p.vx + cos * out, 3 + Math.random() * 4, p.vz - sin * out, 0.07 + Math.random() * 0.08, 0.9, 1, 1, 0.15);
      }
      this.shake = Math.max(this.shake, 0.1 * hard);
    }
  }

  /** Metres between two people in the lobby, seen from `d` metres away. */
  private lineup(d: number): number {
    return 2 * d * Math.tan((this.baseFov * Math.PI) / 360) * this.camera.aspect * 0.2;
  }

  private placeCamera(dt: number) {
    const p = this.skier;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const riding = this.state === 'playing' && !p.dead;
    const fast = Math.min(1, p.speed / 56);
    // Surges and scrubs, felt as g: the camera is left behind by a burst of speed and catches up when you slow.
    if (dt > 0) {
      const change = riding ? THREE.MathUtils.clamp((p.speed - this.lastSpeed) / dt, -40, 40) : 0;
      this.accel += (change - this.accel) * ease(6);
    }
    this.lastSpeed = p.speed;
    this.gLoad += ((riding && p.grounded ? Math.min(2.5, p.load) : 0) - this.gLoad) * ease(5);
    const surge = THREE.MathUtils.clamp(this.accel, -12, 24);
    // Snow talks through the skis: ice chatters hard, a tuck rides it smoother.
    // Past about 150 km/h the skis start to buck: the shake climbs steeply, in the air too, and big air buffets.
    this.hyper += ((riding ? THREE.MathUtils.clamp((p.speed - 42) / 30, 0, 1) : 0) - this.hyper) * ease(3);
    const buffet = riding && !p.grounded && !p.cable ? THREE.MathUtils.clamp((p.clearance - 8) / 25, 0, 1) * 0.04 : 0;
    const rumble = riding ? (p.grounded ? fast * (p.sled ? 0.04 : 0.022) * (p.icy ? 2.2 : p.snow === 'powder' ? 0.55 : 1) * (p.tuck ? 0.8 : 1) + p.chatter * (0.025 + fast * 0.04) + p.jolt * 0.07 + Math.abs(p.heel) * fast * 0.03 + this.hyper * this.hyper * (p.skid > 0.3 ? 0.12 : 0.08) : this.hyper * 0.03) + buffet + this.danger * this.danger * 0.11 + (p.surf > 0 ? 0.04 : 0) + (p.rageTime > 0 ? 0.02 : 0) : 0;
    const jitter = () => (Math.random() - 0.5) * (this.shake + rumble) * 1.4 * this.shakeScale;
    const cam = this.camera;

    // While the mountain falls, the camera swings up to watch it.
    const gaze = riding && this.slide.active ? THREE.MathUtils.smoothstep(Math.sin(Math.min(1, this.slide.time / 2.9) * Math.PI), 0, 0.5) * 0.62 : 0;
    const lookBack = this.cinematic > 0 || this.lookingBack;
    const prey = lookBack && this.cinematic <= 0 && this.eagle.hunting ? this.eagle.position : null;
    const tucked = riding && p.grounded && p.tuck ? 1 : 0;
    this.locked += (tucked - this.locked) * ease(tucked ? 4 : 7);
    const falling = riding && !p.grounded && !p.cable ? Math.min(1, p.airTime * 1.4) * Math.min(1, p.clearance / 5) : 0;
    this.float += (falling - this.float) * ease(falling > this.float ? 3 : 10);
    const power = riding ? (p.overdrive > 0 ? 1 : 0) + (p.boost > 0 ? 0.35 : 0) + (p.rageTime > 0 ? 0.5 : 0) : 0;
    this.thrust += (Math.min(1.4, power) - this.thrust) * ease(power > this.thrust ? 9 : 2.2);
    this.focusShown += ((this.focusing ? 1 : 0) - this.focusShown) * ease(9);
    const fov = this.baseFov + fast * fast * (this.firstPerson ? 26 : 19) + surge * (this.firstPerson ? 0.32 : 0.26) + this.locked * 5 + (p.drifting ? 3 + p.charge * 5 : 0) + this.thrust * (this.firstPerson ? 11 : 8) + this.punch * (this.firstPerson ? 1 : 0.6) - this.focusShown * 15 - (this.firstPerson ? 0 : this.aloft * 8) + (p.rageTime > 0 ? 9 : 0) + (this.firstPerson ? 8 + this.float * 9 : 0) + this.hyper * this.hyper * (this.firstPerson ? 10 : 7);
    // Up there a longer lens: the rider big, the mountains close behind.
    this.aloft += ((riding && (p.chute || p.hoverLeft > 0) ? 1 : 0) - this.aloft) * ease(2.5);
    this.soar += ((riding && p.hoverLeft > 0 ? 1 : 0) - this.soar) * ease(3);
    const staged = this.intro > 0 || this.sinceFinish >= 0;
    // A long lens for whatever is being carried off back there.
    // Wide enough to feel the wind, never so wide the world turns into a fishbowl.
    const lens = prey ? THREE.MathUtils.clamp(52 - prey.distanceTo(cam.position) * 0.4, 20, 50) : Math.min(fov, this.baseFov + (this.firstPerson ? 50 : 40));
    cam.fov += ((p.dead || staged ? this.baseFov - 6 : lens) - cam.fov) * ease(this.punch > 1 ? 14 : 6);
    cam.updateProjectionMatrix();

    if (p.dead) {
      // Orbit the ragdoll while it flies.
      const c = this.models[0]!.centre;
      this.lookAt.lerp(c, ease(12));
      const a = this.chaseYaw + Math.min(1, this.crashTimer / CRASH_TIME) * 1.1;
      const d = this.eagle.carrying ? 10 : 6.5;
      const x = c.x + Math.sin(a) * d;
      const z = c.z + Math.cos(a) * d;
      const y = Math.max(c.y + 3.4, height(x, z) + 2.2);
      cam.position.lerp(new THREE.Vector3(x, y, z), ease(5));
      cam.position.x += jitter();
      cam.position.y = Math.max(cam.position.y + jitter(), height(cam.position.x, cam.position.z) + 0.8);
      cam.lookAt(this.lookAt);
      return;
    }

    if (this.state === 'ready' && this.online) {
      // The party, lined up and facing you. Each has a fifth of the width, which the names underneath match.
      const d = cam.aspect > 1 ? 6.4 : 9;
      const s = this.lineup(d);
      const x = p.x - 1.5 * s;
      cam.fov = this.baseFov;
      cam.updateProjectionMatrix();
      cam.position.set(x + Math.sin(this.time * 0.4) * 0.12, p.y + 0.75, p.z - d);
      cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.5);
      cam.lookAt(x, p.y + 0.95, p.z);
      this.lookAt.set(x, p.y, p.z);
      return;
    }

    if (this.state === 'ready') {
      // Title: a slow orbit of the skier, framed right of the words on wide screens.
      const c = this.models[0]!.centre;
      const a = Math.PI - 0.55 + Math.sin(this.time * 0.25) * 0.5;
      const wide = cam.aspect > 1;
      const d = wide ? 3.5 : 4.4;
      cam.position.set(c.x + Math.sin(a) * d, c.y + 0.35, c.z + Math.cos(a) * d);
      cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.5);
      cam.lookAt(c.x, c.y + (wide ? 0.1 : -0.1), c.z);
      if (wide) cam.rotateY(0.3);
      this.lookAt.set(c.x, c.y, c.z - 8);
      return;
    }

    if (this.intro > 0) {
      // From the faces on the start line, round to the place the race is played from.
      const t = THREE.MathUtils.smootherstep(1 - this.intro / INTRO, 0.12, 1);
      const a = THREE.MathUtils.lerp(Math.PI - 0.65, 0, t);
      const d = THREE.MathUtils.lerp(6.2, 5.2, t);
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      const y = p.y + THREE.MathUtils.lerp(1.1, 2.3, t) + Math.sin(t * Math.PI) * 1.4;
      cam.position.set(x, Math.max(y, height(x, z) + 0.8), z);
      this.lookAt.set(p.x, p.y + THREE.MathUtils.lerp(1.2, 0.2, t), p.z - 9 * t);
      cam.lookAt(this.lookAt);
      return;
    }

    if (this.ceremony) {
      // Low in front of the podium, drifting slowly, with the words on the left.
      const { base, time } = this.ceremony;
      const t = Math.min(1, time / 9);
      const a = Math.PI + THREE.MathUtils.lerp(-0.32, 0.22, THREE.MathUtils.smootherstep(t, 0, 1));
      const d = cam.aspect > 1 ? 7.4 : 10.5;
      const x = base.x + Math.sin(a) * d;
      const z = base.z + Math.cos(a) * d;
      cam.fov = cam.aspect > 1 ? 46 : 62;
      cam.updateProjectionMatrix();
      cam.position.set(x, Math.max(base.y + 1.7, height(x, z) + 0.9), z);
      this.lookAt.set(base.x, base.y + 1.75, base.z);
      cam.lookAt(this.lookAt);
      if (cam.aspect > 1) cam.rotateY(0.27);
      return;
    }

    if (this.sinceFinish >= 0) {
      // Past the line: swing round to the skier's face while they brake. The results sit beside them.
      const t = THREE.MathUtils.smootherstep(this.sinceFinish, 0, 2.2);
      const c = this.models[0]!.centre;
      const a = this.chaseYaw + t * (Math.PI - 0.5);
      const d = THREE.MathUtils.lerp(6, 4.2, t);
      const x = c.x + Math.sin(a) * d;
      const z = c.z + Math.cos(a) * d;
      cam.position.set(x, Math.max(c.y + THREE.MathUtils.lerp(1.6, 0.5, t), height(x, z) + 0.6), z);
      cam.lookAt(c);
      if (cam.aspect > 1) cam.rotateY(0.3 * t);
      return;
    }

    const flat = Math.hypot(p.vx, p.vz);
    const travel = p.grounded ? p.pitch : Math.max(-0.75, Math.atan2(p.vy, flat) * 0.75);
    this.chasePitch += (travel - this.chasePitch) * ease(p.grounded ? 5 : 2.6);
    this.chaseYaw += (p.yaw - this.chaseYaw) * ease(5);
    const fx = -Math.sin(this.chaseYaw);
    const fz = -Math.cos(this.chaseYaw);

    if (lookBack) {
      // In front of the skier, looking back up the mountain at what is coming.
      const x = p.x + fx * 7 + 2;
      const z = p.z + fz * 7;
      cam.position.set(x + jitter(), Math.max(p.y + 0.6, height(x, z) + 1.1) + jitter(), z);
      if (prey) cam.lookAt(prey.x, prey.y - 1, prey.z);
      else cam.lookAt(p.x - fx * 30, p.y + 15, p.z - fz * 30);
      this.lookAt.set(p.x, p.y + 1, p.z);
      return;
    }

    if (this.firstPerson && this.state === 'playing' && this.cine.left <= 0) {
      // The neck steadies the head: it follows the line of travel, looks into turns and over lips, and ducks on landings.
      this.models[0]!.eye(cam.position);
      const on = p.sled ? 0.3 : 0.2;
      const head = new THREE.Vector3(p.x - Math.sin(p.yaw) * on, p.y + (p.heavy ? 1.46 : p.sled ? 1.12 : 1.56) + this.dip * 0.95 - this.locked * (p.sled ? 0.3 : 0.2) + Math.sin(p.pitch) * on, p.z - Math.cos(p.yaw) * on);
      // In a trick or a hand flip the head goes round with the body. Eased in and out so it never snaps.
      const spinning = !p.grounded && !p.cable && (p.move !== null || p.turnedOver > 0.3) ? 1 : 0;
      this.spinView += (spinning - this.spinView) * ease(spinning ? 12 : 7);
      const spin = this.spinView > 0.02;
      if (!spin) cam.position.lerp(head, p.sled ? 0.85 : 0.9);
      else cam.position.lerp(head, (p.sled ? 0.85 : 0.9) * (1 - this.spinView)).add(new THREE.Vector3(0, 0.1, -0.22).applyQuaternion(this.models[0]!.group.quaternion).multiplyScalar(this.spinView));
      // Every bump in the snow comes up through the knees: quick chatter, a slow breath, and a lean into the turn.
      const t = this.time;
      const bob = p.grounded ? (Math.sin(t * 23) * 0.6 + Math.sin(t * 37 + 1) * 0.4) * 0.016 * fast + Math.sin(t * 2.4) * 0.012 : 0;
      const inward = p.grounded ? this.steer * 0.26 * fast : 0;
      cam.position.x += jitter() * 0.5 + Math.cos(p.yaw) * inward;
      cam.position.y += bob + jitter() * 0.6 - Math.abs(inward) * 0.5;
      cam.position.z -= Math.sin(p.yaw) * inward;
      this.gazePitch += ((p.grounded ? p.pitch * 0.82 : Math.max(-0.36, Math.atan2(p.vy, flat) * 0.5)) - this.gazePitch) * ease(p.grounded ? 7 : 3);
      this.gazeYaw += (p.yaw - this.steer * (p.grounded ? 0.2 : 0.08) - this.gazeYaw) * ease(9);
      cam.rotation.order = 'YXZ';
      // Through your own eyes the whole world goes round.
      cam.rotation.set(this.gazePitch + (p.sled ? 0.05 : -0.19 + fast * 0.04 - this.float * 0.06) + this.dip * 0.34, this.gazeYaw - (this.eyesOn ? this.glance.x * 0.6 : 0), this.roll * (0.85 + Math.min(1.5, this.gLoad) * 0.1));
      // Always somewhere down the hill. Only the mouse can make you stare at your boots.
      cam.rotation.x = THREE.MathUtils.clamp(cam.rotation.x, -0.78, 0.6) - (this.eyesOn ? this.glance.y * 0.5 : 0);
      if (spin) cam.quaternion.slerp(this.models[0]!.group.quaternion, this.spinView);
      return;
    }

    // Chase camera follows the line of travel, not the skier's spin, so tricks stay readable.
    const back = (p.heavy ? 5.6 : p.sled ? 4.4 : 4.2) + (p.chute ? 4.2 : 0) + this.towView * 4.5 - (p.hoverLeft > 0 ? 0.5 : 0) + fast * 0.7 + Math.max(0, surge) * 0.035 + (p.grounded ? 0 : p.move ? 1.9 : 1) + this.punch * 0.05 + this.thrust * 1.3 - this.locked * 2.1 - this.focusShown * 0.7;
    const cos = Math.cos(this.chasePitch);
    const sin = Math.sin(this.chasePitch);
    const x = p.x - fx * cos * back;
    const z = p.z - fz * cos * back;
    const ground = height(x, z);
    const floor = p.surf > 0 ? p.y - 1 : Math.max(ground, tunnelAt(-z) ? ground : surfaceHeight(x, z));
    // Sinks closer to the snow with speed, which makes the ground rush.
    let y = Math.max(p.y - sin * back + 3.35 + (p.heavy ? 0.85 : p.sled ? 0.45 : 0) - fast * fast * 0.8 + (p.chute ? 1.6 : 0) - this.towView * 2.2 + this.soar * 2.3 - this.thrust * 0.3 - this.locked * 0.85 + this.dip * 0.95, floor + 0.9);
    if (tunnelAt(-z)) y = Math.min(y, rimHeight(x, z) + TUNNEL_ROOF - 2);
    cam.position.set(x + jitter(), y + jitter(), z);
    // Snow close behind pushes the camera up onto the rider's shoulder and keeps it out in the open.
    const reach = this.slide.active && !this.slide.under && p.surf <= 0 ? this.slide.depthAt(-z, x - trackCenter(-z)) + 2.5 : 0;
    if (reach > 0) {
      const k = Math.min(1, reach / Math.max(1, -fz * cos * back)) * 0.72;
      cam.position.x += (p.x - cam.position.x) * k;
      cam.position.z += (p.z - cam.position.z) * k;
      cam.position.y = Math.max(cam.position.y, p.y + 1.7);
    }
    // Beside the rope, not on it.
    this.aside += ((p.cable ? -p.cable.line.side : 0) - this.aside) * ease(4);
    cam.position.x += this.aside * 2.1;
    cam.position.y += Math.abs(this.aside) * 0.5;
    // Look into the turn, the way a rider does.
    const into = this.steer * (p.grounded ? 1.5 : 0.6);
    // On the wings the view swings out to the side of the turn, so you see the whole span bank.
    cam.position.x += this.soar * (1.6 - this.steer * 1.8);
    // Under the eagle, off to one side: rider, wings and the drop below all in frame.
    cam.position.x += this.towView * 2.4;
    this.lookAt.set(p.x + fx * cos * 9 - fz * into, p.y + sin * 9 + 1.7 - this.soar * 3.4, p.z + fz * cos * 9 + fx * into);
    cam.up.set(0, 1, 0);
    const focus = new THREE.Vector3().copy(this.lookAt);
    if (gaze > 0) {
      const ts = this.slide.towerS;
      const tx = trackCenter(ts) + this.slide.towerSide * 38 * (1 - this.slide.fall);
      const aim = new THREE.Vector3(tx, rimHeight(trackCenter(ts), -ts) + 62 - this.slide.fall * 20, -ts).sub(cam.position).setLength(12);
      focus.sub(cam.position).lerp(aim, gaze).add(cam.position);
    }
    cam.lookAt(focus);
    // A loaded carve leans the whole view with you.
    cam.rotateZ(this.roll * (0.42 + Math.min(1.5, this.gLoad) * 0.12));
    this.golden = 0;
    if (this.cine.left > 0) this.swingRound(cam);
    else if (this.bossCam.left > 0) this.bossSwing(cam);
  }

  /** Off the boss jump: the camera swings out wide and round to the front, so the whole drop opens up under the rider. */
  private bossSwing(cam: THREE.PerspectiveCamera) {
    const p = this.skier;
    const c = this.models[0]!.centre.clone();
    const u = 1 - this.bossCam.left / this.bossCam.length;
    const w = THREE.MathUtils.smoothstep(u, 0, 0.14) * (1 - THREE.MathUtils.smoothstep(u, 0.72, 1));
    const flat = Math.hypot(p.vx, p.vz) || 1;
    const fwd = new THREE.Vector3(p.vx / flat, 0, p.vz / flat);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const turn = this.bossCam.side * THREE.MathUtils.lerp(0.7, 2.3, THREE.MathUtils.smootherstep(u, 0, 1));
    const d = 10.5;
    const at = c.clone().addScaledVector(fwd, -Math.cos(turn) * d).addScaledVector(right, Math.sin(turn) * d);
    at.y += 1.2 - u * 2.5;
    at.y = Math.max(at.y, surfaceHeight(at.x, at.z) + 0.8);
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(6).add(cam.position).lerp(c.clone().addScaledVector(fwd, 3), w);
    cam.position.lerp(at, w);
    cam.lookAt(look);
    cam.rotateZ(this.bossCam.side * 0.06 * w);
    cam.fov = THREE.MathUtils.lerp(cam.fov, 68, w);
    cam.updateProjectionMatrix();
  }

  /**
   * A big trick against the sun: the camera drops below and behind, on the far side from the light, so the rider goes
   * dark across it and it bursts out beside them. Then back in time to land.
   */
  private swingRound(cam: THREE.PerspectiveCamera) {
    const p = this.skier;
    const c = this.models[0]!.centre.clone();
    const u = 1 - this.cine.left / this.cine.length;
    const w = THREE.MathUtils.smoothstep(u, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(u, 0.76, 1));
    this.golden = w;
    // Away from the sun, sweeping slowly past it.
    const sweep = this.cine.side * THREE.MathUtils.lerp(-0.42, 0.34, THREE.MathUtils.smootherstep(u, 0, 1));
    const from = Math.atan2(-SUN_DIR.x, -SUN_DIR.z) + sweep;
    const d = THREE.MathUtils.lerp(4.4, 3.1, Math.sin(u * Math.PI));
    const at = new THREE.Vector3(c.x + Math.sin(from) * d, c.y - d * 0.3, c.z + Math.cos(from) * d);
    at.y = Math.max(at.y, height(at.x, at.z) + 0.5, surfaceHeight(at.x, at.z) + 0.5);
    // The rider sits off to one side, leaving the sun its own half of the frame.
    const right = new THREE.Vector3(Math.cos(from), 0, -Math.sin(from));
    const aim = c.clone().addScaledVector(right, this.cine.side * 0.75);
    aim.y += 0.25;
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(6).add(cam.position).lerp(aim, w);
    cam.position.lerp(at, w);
    // Keep the rider out from under the lens while it passes.
    if (cam.position.distanceTo(c) < 2.4) cam.position.sub(c).setLength(2.4).add(c);
    cam.lookAt(look);
    cam.rotateZ(this.cine.side * 0.12 * w + p.vx * 0.002);
    cam.fov = THREE.MathUtils.lerp(cam.fov, 50, w);
    cam.updateProjectionMatrix();
  }

  /** The slide is hollow, so the camera must never be seen inside it. Under the snow there is only white. */
  private smother(dt: number) {
    const c = this.camera.position;
    const riding = this.state === 'playing' && this.slide.active && !this.slide.under && this.skier.surf <= 0;
    const under = riding && c.y < rimHeight(c.x, c.z) + 20 ? THREE.MathUtils.smoothstep(this.slide.depthAt(-c.z, c.x - trackCenter(-c.z)), -1.5, 1) : 0;
    this.smothered += (under - this.smothered) * (1 - Math.exp(-dt * (under > this.smothered ? 30 : 7)));
  }

  private light() {
    const p = this.skier;
    const look = this.world.look(p.distance);
    this.airDark = look.inTunnel;
    this.fog.color.copy(look.haze);
    // From up high the whole range stands clear.
    this.fog.near = look.fogNear + this.aloft * (look.fogFar - look.fogNear) * 0.5;
    this.fog.far = look.fogFar * (1 + this.aloft * 1.3);
    this.sun.color.copy(look.sun);
    this.sun.intensity = look.sunPower;
    this.hemi.color.copy(look.hemiSky);
    this.hemi.groundColor.copy(look.hemiGround);
    this.hemi.intensity = look.hemiPower;

    // Snap the shadow box to whole units so shadows do not shimmer.
    const at = p.dead ? this.models[0]!.centre : this.lookAt;
    const tx = Math.round(at.x);
    const lead = this.lite ? 12 : 22;
    const tz = Math.round(at.z - lead);
    const ty = Math.round(at.y - lead * 0.35);
    this.sun.target.position.set(tx, ty, tz);
    this.sun.position.set(tx, ty, tz).addScaledVector(SUN_DIR, 130);
  }

  // --- HUD -------------------------------------------------------------------

  private place(): number {
    return 1 + this.rivals.filter((r) => r.skier.distance > this.skier.distance).length;
  }

  private nextFeature(): Callout | null {
    const s = this.skier.distance;
    let best: Callout | null = null;
    const offer = (type: Callout['type'], at: number | undefined) => {
      if (at === undefined || at <= s || at - s > 190) return;
      if (!best || at - s < best.distance) best = { type, distance: at - s };
    };
    for (const id of new Set([...featuresNear(s), ...featuresNear(s + 150)])) {
      const type = featureType(id);
      if (type === 'ramp' || type === 'bigRamp') offer(type, getRamp(id)?.lip);
      else if (type === 'logs') logRows(id).forEach((row) => offer('logs', row));
      else if (type === 'crevasse') offer('crevasse', getCrevasse(id)?.start);
      else if (type === 'gates') offer('gates', gatesOf(id).find((g) => g.s > s)?.s);
    }
    offer('tunnel', tunnelOf(this.zone).start);
    if (isRace()) for (const x of course.sections) {
      if (x.type === 'bends') {
        offer('bends', x.s);
        const now = best as Callout | null;
        if (now?.type === 'bends' && now.distance === x.s - s) now.limit = bendSpeed(x);
      }
      if (x.type === 'routes') offer('cable', cableOf(x).from + 10);
    }
    return best;
  }

  /** Where a skier sits across the view, -1 left to 1 right, for panning their voice. */
  private tagX(skier: { x: number; y: number; z: number }): number {
    const v = new THREE.Vector3(skier.x, skier.y + 1.5, skier.z).project(this.camera);
    return v.z < 1 && Number.isFinite(v.x) ? THREE.MathUtils.clamp(v.x, -1, 1) : 0;
  }

  private racerInfo(): RacerInfo[] {
    const me = this.skier;
    const v = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    const riding = this.state === 'playing' && !me.dead;
    const talk = this.chatter.now;
    return [
      { name: 'You', color: hex(this.outfit.jacket), distance: me.distance, x: me.x, yaw: me.yaw, away: false, tag: null, say: '', shown: 0 },
      ...this.rivals.map(({ spec, skier, away }, i) => {
        v.set(skier.x, skier.y + 2.1, skier.z).project(this.camera);
        const near = riding && !away && !skier.dead && Math.abs(skier.distance - me.distance) < 130;
        const visible = near && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
        return {
          name: spec.name,
          color: hex(spec.outfit.jacket),
          distance: skier.distance,
          x: skier.x,
          yaw: skier.yaw,
          away,
          say: visible && talk?.who === i && !talk.radio ? talk.text : '',
          shown: talk?.who === i ? talk.shown : 0,
          tag: visible ? { x: (v.x + 1) / 2, y: (1 - v.y) / 2 } : null,
        };
      }),
    ];
  }

  private emitTick() {
    const p = this.skier;
    const airborne = !p.grounded && !p.dead && p.airTime > 0.25;
    const trick = airborne ? p.trick : null;
    const racers = this.racerInfo();
    this.events.emit('tick', {
      watching: this.watching === null ? '' : this.rivals[this.watching]!.spec.name,
      hint: this.hint,
      course: course.id,
      eagle: this.eagle.hunting,
      hunt: course.hunt ? { threat: this.hunt.threat(this.eagle), dodged: this.hunt.dodged } : null,
      cine: this.cine.left > 0.15,
      phase: this.intro > 0 ? 'intro' : this.sinceFinish >= 0 ? 'finish' : this.countdown > 0 ? 'grid' : 'run',
      gap: isRace() && this.countdown <= 0 ? this.gap() : null,
      speed: this.countdown > 0 ? 0 : p.speed,
      distance: p.distance,
      score: p.score,
      combo: p.combo,
      airborne,
      clearance: p.clearance,
      trick: trick?.name ?? '',
      trickPoints: (trick?.points ?? 0) * p.combo,
      boosting: p.boost > 0 || p.rageTime > 0,
      braking: p.braking,
      tucking: p.tuck,
      rage: p.rage,
      raging: p.rageTime / RAGE_TIME,
      rocket: 1 - p.rocketWait / ROCKET_TIME,
      hover: p.hoverLeft > 0 ? p.hoverLeft / HOVER_LAST : 1 - p.hoverWait / HOVER_TIME,
      hovering: p.hoverLeft > 0,
      shield: 1 - p.shieldWait / SHIELD_TIME,
      focus: this.focus,
      focusing: this.focusing,
      stick: this.stick(),
      avalanche: this.slide.active && p.surf <= 0 ? Math.max(0, p.distance - this.slide.distance) : null,
      surfing: p.surf / SURF_TIME,
      dive: {
        cue: p.dead ? 'none' : (p.plunge && !p.plunge.boosted && p.plunge.kind === 'lake' && !p.plunge.sled) || p.spring > 0 ? 'jump' : 'none',
      },
      race: isRace() ? { time: this.finishTimes[this.rivals.length] ?? this.runTime, left: Math.max(0, course.length - p.distance) } : null,
      next: p.dead ? null : this.nextFeature(),
      zone: this.zone,
      place: this.place(),
      racers,
      talk: this.talkLine(racers),
      letters: course.flying ? -1 : this.letters,
      talon: p.talon,
      near: this.time < this.near.until ? { text: this.near.text, id: this.near.id } : null,
      rewind: this.rewinding ? 'running' : this.canRewind ? (isRace() ? 'race' : `${this.rewindsLeft}`) : null,
    });
  }

  /** The line being said, as a subtitle with a name tag, when there is no bubble over the speaker to carry it. */
  private talkLine(racers: RacerInfo[]): Tick['talk'] {
    const s = this.chatter.now;
    if (!s || this.state !== 'playing' || this.watching !== null || racers[s.who + 1]?.say) return null;
    const r = this.rivals[s.who];
    if (!r) return null;
    return { name: s.name, color: hex(r.spec.outfit.jacket), text: s.text, shown: s.shown, radio: s.radio };
  }

  // --- Rendering -------------------------------------------------------------

  private resize() {
    // Asleep there is nobody to size it for. Waking up does it.
    if (!this.active) return;
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h || !this.post) return;
    const cap = this.mode === 'phone' ? 1.5 : 2;
    const dpr = Math.max(0.6, Math.min(window.devicePixelRatio, cap) * this.resolution);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    this.renderer.setSize(pw, ph, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.post.resize(pw, ph);
    this.camera.aspect = w / h;
    this.baseFov = w < h ? 74 : 56;
    this.camera.updateProjectionMatrix();
    this.powder.resize(ph, this.baseFov + 10);
    this.dust?.resize(ph, this.baseFov + 10);
  }

  /** Render one frame on demand. */
  renderNow() {
    const p = this.skier;
    const riding = this.state === 'playing' && !p.dead;
    const fast = Math.max(0, Math.min(1, (p.speed - 14) / 42));
    this.renderer.info.reset();
    // Where the sun sits in frame. It fades as it leaves view, and never shows underground.
    const sun = this.sunOnScreen.copy(SUN_DIR).multiplyScalar(600).add(this.camera.position).project(this.camera);
    const ahead = sun.z < 1 ? 1 : 0;
    const out = Math.max(Math.abs(sun.x), Math.abs(sun.y));
    const dark = this.world.look(p.distance).inTunnel;
    sun.set(sun.x / 2 + 0.5, sun.y / 2 + 0.5, ahead * THREE.MathUtils.smoothstep(2.1 - out, 0, 1.1) * (1 - dark));
    this.post.render({
      sun,
      sunColor: this.sun.color,
      blur: riding && this.cinematic <= 0 ? fast * fast * 0.08 + Math.max(0, this.accel - 6) * 0.0025 + (p.rageTime > 0 ? 0.05 : 0) + this.thrust * 0.05 + this.hyper * 0.02 : 0,
      amber: this.zone % ZONES.length === 2 ? 1 : 0,
      golden: riding && this.cine.left > 0 ? this.golden : 0,
      rush: riding && this.cine.left <= 0 && this.cinematic <= 0 ? THREE.MathUtils.clamp((p.speed - 28) / 40, 0, 0.7) + Math.max(0, this.accel - 8) * 0.012 + this.hyper * 0.35 + this.thrust * 0.5 + this.draft * 0.45 + (this.skier.move ? 0.35 : 0) : 0,
      frost: this.state === 'playing' ? p.frost : 0,
      rage: riding ? Math.min(1, p.rageTime * 2) : 0,
      danger: riding && this.slide.active ? this.danger : 0,
      focus: riding ? this.focusShown : 0,
      flash: Math.max(this.flash * 0.6, this.smothered * 0.93),
      time: this.time % 100,
    });
  }

  debug() {
    const p = this.skier;
    return {
      course: course.id,
      time: +this.runTime.toFixed(2),
      state: this.state,
      speed: +p.speed.toFixed(1),
      distance: Math.round(p.distance),
      off: +(p.x - trackCenter(p.distance)).toFixed(1),
      grounded: p.grounded,
      frost: +p.frost.toFixed(2),
      rage: +p.rage.toFixed(2),
      surf: +p.surf.toFixed(1),
      place: this.place(),
      zone: this.zone,
      score: p.score,
      slide: this.slide.active ? Math.round(p.distance - this.slide.distance) : null,
      lite: this.lite,
      resolution: +this.resolution.toFixed(2),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.friends.dispose();
    this.resizeObserver.disconnect();
    this.container.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    this.container.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseInput);
    window.removeEventListener('pointerdown', this.firstGesture);
    window.removeEventListener('keydown', this.firstGesture);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.gold.dispose();
    this.line.dispose();
    this.peakView.dispose();
    this.shock.dispose();
    this.holes.dispose();
    this.burner.dispose();
    this.beacon.dispose();
    this.audio.dispose();
    this.world.dispose();
    this.dust?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.events.removeAll();
  }
}
