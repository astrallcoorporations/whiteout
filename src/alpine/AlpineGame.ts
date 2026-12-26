import * as THREE from 'three';
import { Eagle } from '../Eagle';
import { Skier } from '../Skier';
import { SkiAudio } from '../SkiAudio';
import { OUTFITS } from '../models';
import { KeyStick } from '../steer';
import { along, Alps, OVERLOOK } from './alps';
import { Course, DROPS, LAKE_Z } from './course';
import type { CustomMap } from './custom';
import { Dares, type Deed } from './dares';
import { hundredths, medalTimesOf } from './custom';
import { Maker } from './maker';
import { Pace } from './perf';
import { HARDNESS, Rider, type RiderEvent, type RiderInput } from './rider';
import { bank, combine, loadProgress, saveProgress } from './save';
import { Score } from './score';
import { Screen } from './screen';
import { View } from './view';
import {
  FRESH_PROGRESS,
  type AlpineApi,
  type AlpineEvents,
  type AlpineRide,
  type AlpineState,
  type AlpineTick,
  type Light,
  type MenuView,
  type Objective,
  type Progress,
  type Quality,
  type Region,
  type StartOptions,
} from './types';

const PHONE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const DROP_IN = 1.9;
const FALL = 1.5;
/** How far under the snow someone who has gone in ends up, metres. */
const DEEP = 0.62;
/** Metres behind you that a slide in free ride starts from, and the seconds it runs for. */
const SLIDE_FROM = 62;
const SLIDE_FOR = 19;
/** Milliseconds a frame may take: 70 a second with a little to spare. */
const TARGET = 13.4;

const LEVELS = {
  low: { range: [0.55, 0.8], detail: 1.25, near: 24, mid: 70, far: 1500, fine: false, flakes: 0.4, density: 0.55, dpr: 1 },
  medium: { range: [0.62, 1], detail: 1.3, near: 40, mid: 92, far: 2100, fine: true, flakes: 0.7, density: 0.8, dpr: 1 },
  high: { range: [1, 1], detail: 1.95, near: 58, mid: 140, far: 2900, fine: true, flakes: 1, density: 1, dpr: 1.5 },
} as const;

type Handlers = { [K in keyof AlpineEvents]?: Set<(d: AlpineEvents[K]) => void> };

/** The open mountain: Free Ride, Freestyle, Challenges and Endless, and the live view behind the menus. */
export class AlpineGame implements AlpineApi {
  state: AlpineState = 'off';
  progress: Progress = { ...FRESH_PROGRESS };
  readonly renderer: THREE.WebGLRenderer;
  readonly alps: Alps;
  readonly view: View;
  readonly screen: Screen;
  readonly pace: Pace;
  readonly audio: SkiAudio;
  private ownsRenderer: boolean;
  private ownsAudio: boolean;
  rider!: Rider;
  skier: Skier;
  course!: Course;
  maker: Maker | null = null;
  private missed = 0;
  /** Someone who has fallen: thrown, then under the snow, then in the eagle's talons. */
  private down: { stage: 'thrown' | 'buried' | 'lifted'; t: number; flew: boolean; called: boolean; at: THREE.Vector3; time: number; to: { x: number; z: number; yaw: number }; speed: number } | null = null;
  /** Seconds of free riding until the mountain next lets go. */
  private slideIn = 25;
  private jumpWas = false;
  /** Seconds left of looking over the shoulder at the first slide of a run. */
  private glance = 0;
  private glanced = false;
  private eagle: Eagle | null = null;
  /** Seconds left of a slab you let go, and of the Talon's company. */
  private escort = 0;
  private score = new Score();
  private dares = new Dares();
  private ready: Promise<void> | null = null;
  private loaded = false;
  private handlers: Handlers = {};
  private raf = 0;
  private last = 0;
  private time = 0;
  private menuView: MenuView = 'play';
  private options: StartOptions = { mode: 'freeride', region: 'alpine-peaks', ride: 'skis', intensity: 'normal', light: 'golden' };
  private keys = new Set<string>();
  private pad: Required<Parameters<AlpineApi['touch']>[0]> = { steer: 0, jump: false, brake: false, tuck: false, boost: false, trick: 0, flip: 0, grab: false };
  private steer = 0;
  /** The analogue half of it, and the keys turned into the other. */
  private stick = 0;
  private keyStick = new KeyStick();
  /** Seconds the slow-down key goes on being a flip key after a landing. */
  private flipping = 0;
  private sinceDrop = 0;
  private sinceFall = 0;
  private sinceEnd = -1;
  private runTime = 0;
  private penalty = 0;
  private startY = 0;
  private lowest = 0;
  private lapped = 0;
  private topSpeed = 0;
  private trailDistance = 0;
  private safe = { x: 0, z: 0, yaw: 0, t: 0 };
  private stopped = 0;
  private was = new THREE.Vector3();
  private events: RiderEvent[] = [];
  private pitch = 0;
  private roll = 0;
  private quality: Quality = 'auto';
  private level: 'low' | 'medium' | 'high' = PHONE ? 'low' : 'medium';
  private size = new THREE.Vector2(1, 1);
  private watcher: ResizeObserver;
  private secondLeft = 1;
  private fade = 1;
  private white = 0;
  private tipWas = [new THREE.Vector3(), new THREE.Vector3()];
  private printed = false;
  private closeCall = 0;
  private flatOut = 0;
  /** For playtests: hold the wheel while nobody is at the keys. */
  autopilot: ((g: AlpineGame, input: RiderInput) => void) | null = null;
  /** Stop the clock and draw by hand, for stills. */
  frozen = false;

  constructor(private container: HTMLDivElement, renderer?: THREE.WebGLRenderer, audio?: SkiAudio) {
    this.ownsRenderer = !renderer;
    this.ownsAudio = !audio;
    this.audio = audio ?? new SkiAudio();
    this.renderer = renderer ?? new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // Asking after errors makes the page wait for every shader in turn.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    if (!renderer) container.appendChild(this.renderer.domElement);
    this.alps = new Alps(this.renderer, { samples: 0, treeStep: PHONE ? 13 : 10.5, cast: PHONE ? 2.6 : 1.7 });
    this.view = new View(this.alps);
    // Smoothed in the last pass. Multisampling took a third of the frame on laptop graphics, for the same picture.
    this.screen = new Screen(this.renderer, 0);
    this.pace = new Pace(this.renderer.getContext() as WebGL2RenderingContext, () => LEVELS[this.level].range as unknown as [number, number]);
    this.skier = new Skier({ ...OUTFITS[0]! });
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(container);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.release);
    window.addEventListener('pointerdown', this.gesture);
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.snapshot);
    void this.recall();
  }

  // --- The record ----------------------------------------------------------

  /** The saved record has been read, so writing over it loses nothing. */
  private recalled = false;
  private gone = false;
  private saveTries = 0;
  private saveTimer = 0;

  private async recall(tries = 0) {
    const found = await loadProgress();
    if (this.gone) return;
    if (!found) {
      window.setTimeout(() => void this.recall(tries + 1), Math.min(60, 3 * 2 ** tries) * 1000);
      return;
    }
    const played = this.progress.runs > 0;
    this.recalled = true;
    this.progress = played ? combine(found, this.progress) : found;
    this.emit('progress', this.progress);
    if (played) this.store();
  }

  /** Save the record, and keep trying until it is. */
  private store() {
    window.clearTimeout(this.saveTimer);
    if (!this.recalled) return this.emit('saved', false);
    const p = this.progress;
    void saveProgress(p).then((ok) => {
      if (this.gone || p !== this.progress) return;
      this.emit('saved', ok);
      this.saveTries = ok ? 0 : this.saveTries + 1;
      if (!ok) this.saveTimer = window.setTimeout(() => this.store(), Math.min(60, 2 * 2 ** this.saveTries) * 1000);
    });
  }

  /** A run far enough along to be worth keeping. */
  private get counts() {
    return this.loaded && this.sinceEnd < 0 && this.runTime > 3 && this.rider.distance > 30 && (this.state === 'riding' || this.state === 'crashed' || this.state === 'paused');
  }

  /** Walking away mid-run still counts what you did. */
  private keep() {
    if (!this.counts) return;
    this.progress = this.tally().after;
    this.sinceEnd = 0;
    this.emit('progress', this.progress);
    this.store();
  }

  /** The page may be closing: store the run so far, without ending it. */
  private snapshot = () => {
    if (this.counts && this.recalled) void saveProgress(this.tally().after);
  };

  // --- Talking to the interface --------------------------------------------

  on<K extends keyof AlpineEvents>(event: K, handler: (data: AlpineEvents[K]) => void): () => void {
    const set = ((this.handlers[event] as Set<(d: AlpineEvents[K]) => void> | undefined) ??= new Set() as never) as Set<(d: AlpineEvents[K]) => void>;
    set.add(handler);
    return () => set.delete(handler);
  }

  private emit<K extends keyof AlpineEvents>(event: K, data: AlpineEvents[K]) {
    (this.handlers[event] as Set<(d: AlpineEvents[K]) => void> | undefined)?.forEach((h) => h(data));
  }

  /** The camera is somewhere else all of a sudden: have the ground there ready before anyone sees it. */
  private cut() {
    this.pace.settle(1.2);
    this.view.cut();
    this.fresh = true;
  }
  private fresh = true;

  private go(state: AlpineState) {
    if (state === this.state) return;
    this.state = state;
    this.emit('state', state);
  }

  // --- Coming and going ----------------------------------------------------

  private load(): Promise<void> {
    this.ready ??= (async () => {
      this.go('loading');
      const { alps } = this;
      await alps.load((s) => this.emit('load', s * 0.92));
      this.rider = new Rider(alps.field, alps.solids);
      this.course = new Course(alps);
      alps.scene.add(this.skier.group);
      // The snow as it is drawn: what you see is what holds you.
      this.skier.ground = (x, z) => alps.field.drawn(x, z);
      this.applyLevel();
      await this.skier.seen;
      this.loaded = true;
      this.emit('load', 1);
    })();
    return this.ready;
  }

  /** Counts every change of scene, so one that took a while to get ready knows it has been overtaken. */
  private scene = 0;

  menu(view: MenuView, _region?: Region['id'], light: Light = 'golden') {
    this.keep();
    this.menuView = view;
    const turn = ++this.scene;
    void this.load().then(async () => {
      this.maker?.close();
      await Promise.all([this.alps.setLight(light), this.alps.build(null, 0)]);
      if (turn !== this.scene) return;
      this.course.strike();
      const first = this.state !== 'menu';
      if (first) {
        this.cut();
        this.skier.reset();
        this.upright();
        this.alps.spray.clear();
        this.alps.tracks.clear();
        this.printed = false;
        this.fade = 1;
        this.audio.playMusic('menu');
        await this.prepare();
        if (turn !== this.scene) return;
      }
      this.go('menu');
      this.wake();
    });
  }

  start(options: StartOptions) {
    this.keep();
    this.options = options;
    const turn = ++this.scene;
    void this.load().then(async () => {
      this.maker?.close();
      await Promise.all([this.alps.setLight(options.light), this.alps.build(options.map ?? null, 0)]);
      if (turn !== this.scene) return;
      this.begin();
      this.wake();
    });
  }

  blank(region: Region['id'], light: Light, gates: boolean): CustomMap {
    const { alps } = this;
    const start = this.course.start({ region });
    const pieces: CustomMap['pieces'] = [];
    if (gates) {
      // Down the way the hill runs, leaning back to the middle of the valley, swinging a little from side to side.
      let { x, z } = start;
      for (let i = 1; i <= 50; i++) {
        const to = along(z - 40) - x;
        const yaw = alps.fall(x, z) * 0.45 - Math.atan2(to, 40) * 0.55;
        x -= Math.sin(yaw) * 10;
        z -= Math.cos(yaw) * 10;
        if (i % 10 || !alps.solidGround(x, z)) continue;
        const side = i === 50 ? 0 : (i / 10) % 2 ? 9 : -9;
        pieces.push({ kind: 'gate', x: x + side, z, yaw: alps.fall(x + side, z), size: i === 50 ? 1.4 : 1 });
      }
    }
    return { version: 1, name: 'My map', light, start: { x: start.x, z: start.z, yaw: start.yaw }, pieces, time: 0 };
  }

  make(map: CustomMap) {
    this.keep();
    const turn = ++this.scene;
    void this.load().then(async () => {
      await Promise.all([this.alps.setLight(map.light), this.alps.build(map)]);
      if (turn !== this.scene) return;
      this.maker ??= new Maker(this.container, this.alps, this.view, this.course, this.skier, (e, d) => this.emit(e, d));
      this.cut();
      this.skier.reset();
      this.upright();
      this.alps.spray.clear();
      this.alps.tracks.clear();
      this.fade = 1;
      this.white = 0;
      this.maker.open(map);
      this.audio.playMusic('menu');
      this.go('making');
      this.wake();
    });
  }

  private begin() {
    const o = this.options;
    const { rider, course } = this;
    course.set(o);
    const s = course.start(o);
    this.setRide(o.ride);
    rider.rule = HARDNESS[o.intensity];
    rider.place(s.x, s.z, s.yaw, 6);
    this.skier.reset();
    this.alps.spray.clear();
    this.upright();
    this.alps.tracks.clear();
    this.score.reset();
    this.slideIn = 20 + Math.random() * 12;
    this.glance = 0;
    this.glanced = false;
    this.escort = 0;
    rider.rush = 0.5;
    this.dares.reset(this.progress.runs > 3 ? 2 : 0);
    this.alps.feathers.reset(o.mode === 'freeride' || o.mode === 'freestyle' || o.mode === 'endless');
    this.alps.buried.reset(o.mode !== 'challenge', this.progress.buried ? undefined : 'talon');
    this.missed = 0;
    this.eagle ??= (() => {
      const e = new Eagle();
      e.floor = (x, z) => this.alps.field.base(x, z);
      e.onGrab = () => this.lifted();
      this.alps.scene.add(e.group);
      return e;
    })();
    this.cut();
    this.steer = this.sinceDrop = this.sinceFall = this.runTime = this.penalty = this.topSpeed = this.trailDistance = this.lapped = this.white = this.stopped = this.closeCall = this.flatOut = 0;
    this.sinceEnd = -1;
    rider.distance = 0;
    this.startY = this.lowest = rider.at.y;
    this.alps.slide.gap = 95;
    this.printed = false;
    this.fade = 1;
    this.safe = { x: s.x, z: s.z, yaw: s.yaw, t: 0 };
    this.pitch = Math.asin(THREE.MathUtils.clamp(-(rider.normal.z * -Math.cos(s.yaw) + rider.normal.x * -Math.sin(s.yaw)), -1, 1));
    this.roll = 0;
    this.go('dropin');
    this.emit('objective', this.objective());
    this.audio.playMusic(o.mode === 'endless' ? 'chase' : 'race', o.mode === 'freeride');
    this.audio.dropIn(0.6);
  }

  private objective(): Objective {
    const { course } = this;
    switch (this.options.mode) {
      case 'freeride':
        if (this.alps.slide.active) return { title: 'Avalanche', text: 'Tuck and outrun it', done: false };
        return course.target ? { title: this.dares.done ? `Dares  ${this.dares.done} done` : 'Dare', text: this.dares.text, done: this.dares.finished } : { title: 'Free Ride', text: 'You made it to the lake', done: true };
      case 'freestyle':
        return { title: 'Freestyle', text: 'Land tricks before time runs out', done: false };
      case 'custom':
        return { title: this.options.map!.name, text: course.next >= course.marks.length - 1 ? 'Reach the finish' : 'Take every gate', done: !course.target };
      case 'endless':
        return { title: 'Endless', text: 'Stay ahead of the slide', done: false };
      case 'challenge': {
        const c = course.info!;
        return { title: c.name, text: c.kind === 'gates' ? 'Take every gate' : `Score ${c.medals[2].toLocaleString('en')} for gold`, done: !course.target && c.kind === 'gates' };
      }
    }
  }

  pause() {
    if (this.state !== 'riding' && this.state !== 'dropin' && this.state !== 'crashed') return;
    this.go('paused');
    this.release();
    this.audio.update({ speed: 0, grounded: false, carve: 0, braking: false, active: false, danger: 0, tunnel: 0, raging: false, slow: 1, surfing: false, eyes: false });
  }

  resume() {
    if (this.state !== 'paused') return;
    this.last = 0;
    this.go(this.rider.dead ? 'crashed' : this.sinceDrop < DROP_IN ? 'dropin' : 'riding');
  }

  restart() {
    this.keep();
    if (this.loaded) this.begin();
  }

  finish(): boolean {
    if (!this.counts) return false;
    this.end();
    return true;
  }

  get strong(): boolean {
    return this.pace.scale > 0.98 && this.pace.gpu > 0 && this.pace.gpu < 2;
  }

  sleep() {
    this.keep();
    this.scene++;
    this.maker?.close();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.release();
    if (this.state !== 'off') {
      this.audio.update({ speed: 0, grounded: false, carve: 0, braking: false, active: false, danger: 0, tunnel: 0, raging: false, slow: 1, surfing: false, eyes: false });
      this.go('off');
    }
  }

  private wake() {
    if (this.raf) return;
    this.resize();
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  wear(outfit: Parameters<AlpineApi['wear']>[0]) {
    this.skier.wear({ ...outfit });
  }

  setRide(ride: AlpineRide) {
    this.options.ride = ride;
    if (this.rider) this.rider.ride = ride;
    this.skier.setRide(ride);
  }

  setQuality(quality: Quality) {
    this.quality = quality;
    this.level = quality === 'auto' ? (PHONE ? 'low' : 'medium') : quality;
    if (this.loaded) this.applyLevel();
  }

  private applyLevel() {
    const l = LEVELS[this.level];
    const { alps } = this;
    alps.ground.detail = l.detail;
    Object.assign(alps.forest.reach, { near: l.near, mid: l.mid, far: l.far });
    alps.ground.material.uniforms['uTrees']!.value = l.far;
    const d = alps.ground.material.defines as Record<string, unknown>;
    delete d['FINE'];
    delete d['TRACKS'];
    if (l.fine) Object.assign(d, { FINE: 1, TRACKS: 1 });
    alps.ground.material.needsUpdate = true;
    alps.spray.density = l.density;
    this.pace.scale = l.range[1];
    this.resize();
  }

  setSound(music: number, effects: number) {
    this.audio.setLevels(music, effects);
  }

  setShake(amount: number) {
    this.view.shake = amount;
  }

  touch(input: Parameters<AlpineApi['touch']>[0]) {
    Object.assign(this.pad, input);
  }

  dispose() {
    this.sleep();
    this.watcher.disconnect();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.release);
    window.removeEventListener('pointerdown', this.gesture);
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.snapshot);
    window.clearTimeout(this.saveTimer);
    this.gone = true;
    if (this.loaded) this.alps.dispose();
    this.screen.dispose();
    if (this.ownsAudio) this.audio.dispose();
    if (this.ownsRenderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.handlers = {};
  }

  // --- Hands ---------------------------------------------------------------

  private gesture = () => {
    if (this.state !== 'off') this.audio.unlock();
  };

  private release = () => {
    this.keys.clear();
    Object.assign(this.pad, { steer: 0, jump: false, brake: false, tuck: false, trick: 0, flip: 0, grab: false });
  };

  private onHide = () => {
    if (!document.hidden) return;
    this.pause();
    this.snapshot();
  };

  private onKey = (e: KeyboardEvent) => {
    if (this.state === 'off' || this.state === 'loading') return;
    if (this.state === 'making') return this.maker!.key(e);
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    const down = e.type === 'keydown';
    if (down) this.audio.unlock();
    if (!down) {
      this.keys.delete(e.code);
      return;
    }
    const playing = this.state === 'riding' || this.state === 'dropin' || this.state === 'crashed';
    if (!playing) return;
    if (/^(Space|Tab|Arrow)/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'Escape' || e.code === 'KeyP') this.pause();
    else if (e.code === 'KeyR') this.restart();
    else if (e.code === 'KeyV') this.view.step();
    else if (e.code === 'Tab') this.swap();
  };

  /** Step off one and onto the other, only with both feet on the snow. */
  private swap() {
    if (this.state !== 'riding' || !this.rider.grounded) return;
    const next: AlpineRide = this.rider.ride === 'skis' ? 'sledge' : 'skis';
    this.setRide(next);
    const p = this.rider.at;
    this.alps.spray.burst(p.x, p.y + 0.3, p.z, 26, 3.4, 0.5, this.rider.vel.x * 0.7, 1, this.rider.vel.z * 0.7);
    this.skier.play('pop', 0.6);
    this.audio.whoosh(0, 0.8);
    this.emit('feed', { label: next === 'sledge' ? 'Sledge' : 'Skis', points: 0, tone: 'plain' });
  }

  private read(dt: number): RiderInput {
    const k = this.keys;
    const has = (...c: string[]) => c.some((x) => k.has(x));
    const g = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((p) => p?.connected) : null;
    const axis = (i: number) => (g && Math.abs(g.axes[i] ?? 0) > 0.15 ? g.axes[i]! : 0);
    const held = (i: number) => !!g?.buttons[i]?.pressed;
    // A stick or a thumb already says how much. Keys have to be told apart by how long they are held.
    const stick = this.pad.steer + axis(0);
    this.stick += (stick - this.stick) * (1 - Math.exp(-20 * dt));
    this.steer = THREE.MathUtils.clamp(this.keyStick.step(dt, Number(has('KeyD', 'ArrowRight')) - Number(has('KeyA', 'ArrowLeft'))) + this.stick, -1, 1);
    const up = has('KeyW', 'ArrowUp') || axis(1) < -0.5;
    const down = has('KeyS', 'ArrowDown') || axis(1) > 0.5;
    // Held through a back flip, it is still a flip key on landing. It brakes again once you have let go, or after a moment.
    this.flipping = !down || this.rider.dead ? 0 : this.rider.grounded ? Math.max(0, this.flipping - dt) : 0.45;
    const input: RiderInput = {
      steer: this.steer,
      tuck: up || this.pad.tuck || held(7),
      boost: has('ShiftLeft', 'ShiftRight') || this.pad.boost || held(2),
      brake: (down && this.flipping <= 0) || this.pad.brake || held(1),
      jump: has('Space') || this.pad.jump || held(0),
      flip: (up ? -1 : down ? 1 : 0) || -this.pad.flip,
      grab: has('KeyQ') || held(4) ? -1 : has('KeyE') || held(5) ? 1 : this.pad.trick || (this.pad.grab ? 1 : 0),
    };
    this.autopilot?.(this, input);
    return input;
  }

  // --- Every frame ---------------------------------------------------------

  private resizing = false;

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (this.frozen) return;
    const gap = this.last ? (now - this.last) / 1000 : 1 / 60;
    const dt = Math.min(0.05, gap);
    this.last = now;
    if (gap > 0.25) this.pace.settle();
    const from = performance.now();
    // Changing the size empties the picture, so only ever just before the next one is drawn.
    if (this.resizing) this.resize();
    this.update(dt);
    this.draw();
    const cpu = performance.now() - from;
    if (this.pace.step(dt, cpu, TARGET, this.quality)) this.resizing = true;
    if ((this.secondLeft -= dt) <= 0) {
      this.secondLeft = 1;
      const c = this.alps.counts;
      this.emit('perf', { fps: 1000 / this.pace.frame, frame: this.pace.frame, cpu: this.pace.cpu, gpu: this.pace.gpu, calls: this.calls, triangles: this.triangles, chunks: c.chunks, trees: c.treesDrawn, scale: this.pace.scale, quality: this.level });
    }
  };

  private calls = 0;
  private triangles = 0;

  /** One picture of the way things are now. */
  draw() {
    const { alps, renderer, view } = this;
    alps.shareShadow();
    const old = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = true;
    renderer.info.autoReset = false;
    renderer.info.reset();
    this.pace.begin();
    this.screen.look.fade = this.fade;
    this.screen.look.white = this.white;
    this.screen.look.rush = this.state === 'riding' ? THREE.MathUtils.smoothstep(this.rider.speed, 15, 50) * 0.75 + (this.rider.burning ? 0.3 : 0) : 0;
    this.screen.render(alps.scene, view.camera, alps.mood, this.time);
    this.pace.end();
    this.calls = renderer.info.render.calls;
    this.triangles = renderer.info.render.triangles;
    renderer.shadowMap.enabled = old;
  }

  update(dt: number) {
    if (!this.loaded || this.state === 'off') return;
    const paused = this.state === 'paused';
    if (!paused) this.time += dt;
    this.fade = Math.max(0, this.fade - dt * 1.7);
    switch (this.state) {
      case 'menu':
        this.idle(dt);
        break;
      case 'making':
        this.maker!.step(dt, this.time);
        break;
      case 'dropin':
      case 'riding':
      case 'crashed':
      case 'finished':
        this.play(dt);
        break;
    }
    const focus = this.state === 'menu' ? this.was : this.state === 'making' ? this.maker!.look : this.rider.dead ? this.skier.centre : this.rider.at;
    this.alps.update(paused ? 0 : dt, this.view.camera, focus, this.state === 'menu' || this.state === 'making' ? 12 : 3, this.size.y);
    if (this.fresh) {
      this.fresh = false;
      this.alps.ground.finish(this.view.camera);
    }
    const { at, speed } = this.rider;
    this.eagle?.update(paused ? 0 : dt, this.time, { x: at.x, y: at.y, z: at.z, speed }, null, false);
  }

  /** How a pair of skis lies on the slope here, so neither end digs in. */
  private lie(x: number, z: number, yaw: number) {
    const { field } = this.alps;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const rise = (dx: number, dz: number) => Math.atan2(field.height(x + dx, z + dz) - field.height(x - dx, z - dz), 2 * Math.hypot(dx, dz));
    return { pitch: rise(-s * 0.8, -c * 0.8), roll: rise(c * 0.3, -s * 0.3) };
  }

  private prepared: Promise<unknown> | null = null;
  /** Set the first picture up and compile everything in it, still behind the loading screen. */
  private prepare(): Promise<unknown> {
    if (this.prepared) return this.prepared;
    this.resize();
    this.idle(0);
    this.printed = false;
    this.alps.update(0, this.view.camera, this.was, 12, this.size.y);
    this.alps.ground.finish(this.view.camera);
    this.fresh = false;
    // Some drivers never say they are done. The first picture then waits for them instead.
    const enough = new Promise((r) => setTimeout(r, 5000));
    this.prepared = Promise.race([this.screen.prepare(this.alps.scene, this.view.camera).catch(() => undefined), enough]);
    return this.prepared;
  }

  /** Standing on the overlook, looking out over the valley. */
  private idle(dt: number) {
    const { field } = this.alps;
    const { x, z, yaw } = OVERLOOK;
    const y = field.height(x, z);
    this.was.set(x, y, z);
    this.skier.pose({ position: this.was, yaw, ...this.lie(this.was.x, this.was.z, yaw), stand: 1, steer: 0, brake: 0, air: 0, tuck: 0, pushPhase: -1, speed: 0, kick: 0, dip: 0, cheer: -1, time: this.time }, dt);
    this.view.menu(this.menuView, dt, y);
    this.alps.tracks.centre.x ||= x;
    if (!this.printed) {
      // The way they came: two tracks up to where they stand.
      this.printed = true;
      for (let i = 0; i < 40; i++) for (const s of [-0.16, 0.16]) this.alps.tracks.press(x + s + Math.sin(i * 0.12) * 1.2, z + 0.9 + i * 0.5, x + s + Math.sin((i + 1) * 0.12) * 1.2, z + 0.9 + (i + 1) * 0.5, 0.15, 0.7);
    }
    this.audio.update({ speed: 0, grounded: true, carve: 0, braking: false, active: false, danger: 0, tunnel: 0, raging: false, slow: 1, surfing: false, eyes: false });
  }

  private play(dt: number) {
    const { rider, view } = this;
    this.sinceDrop += dt;
    if (this.state === 'dropin' && this.sinceDrop >= DROP_IN) this.go('riding');
    const input = this.read(dt);
    if (this.state === 'finished') Object.assign(input, { brake: true, jump: false, tuck: false, boost: false, flip: 0, grab: 0, steer: Math.sin(this.time) * 0.3 });
    this.was.copy(rider.at);
    // Small even steps, always landing exactly on this frame, so nothing shivers.
    const n = Math.max(1, Math.ceil(dt * 125));
    this.events.length = 0;
    for (let i = 0; i < n; i++) rider.step(dt / n, input, this.events);
    for (const e of this.events) this.react(e);
    if (rider.dead) {
      // In a hurry: jump up yourself, once you have seen how bad it was.
      if (input.jump && !this.jumpWas && this.sinceFall > 1 && this.state === 'crashed') this.getUp();
      else this.tumble(dt);
    } else {
      this.posture(dt);
      this.snow(dt);
      if (this.state === 'riding' || this.state === 'dropin') this.rules(dt);
    }
    this.jumpWas = input.jump;
    if (this.options.mode === 'freeride') this.avalanche(dt);
    const down = rider.dead ? { at: this.spot2.copy(this.skier.centre), wide: this.down?.stage === 'lifted' ? 9.5 : this.down?.stage === 'buried' ? 6.2 : 5.4 } : null;
    view.chase(rider, dt, Math.min(1, this.sinceDrop / DROP_IN), down, (this.keys.has('KeyF') || (this.glance -= dt) > 0) && !down);
    this.sound(input);
    if (this.state !== 'finished') this.tick();
  }

  private stand = new THREE.Vector3();
  private spot2 = new THREE.Vector3();
  private raised = 0;

  /** How far the skis have to come up so no part of them is under the snow you see. */
  private sunk(c: number, s: number): number {
    const { rider: r } = this;
    const { field } = this.alps;
    const wide = r.ride === 'sledge' ? 0.32 : 0.2;
    let most = 0;
    for (const ahead of [0, 0.85, -0.75])
      for (const side of [-wide, wide]) {
        const dx = -s * ahead + c * side;
        const dz = -c * ahead - s * side;
        const ski = r.at.y - (dx * r.normal.x + dz * r.normal.z) / Math.max(0.3, r.normal.y);
        most = Math.max(most, field.drawn(r.at.x + dx, r.at.z + dz) - ski);
      }
    return Math.min(1.6, most);
  }

  private posture(dt: number) {
    const { rider: r } = this;
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    // The slope under the skis, along them and across them.
    const up = r.grounded ? Math.asin(THREE.MathUtils.clamp(r.normal.z * c + r.normal.x * s, -1, 1)) : THREE.MathUtils.clamp(Math.atan2(r.vel.y, Math.hypot(r.vel.x, r.vel.z)) * 0.55 + 0.08, -0.6, 0.4);
    const across = r.grounded ? Math.asin(THREE.MathUtils.clamp(-(r.normal.x * c - r.normal.z * s), -1, 1)) : 0;
    const lean = r.grounded ? -r.lean * Math.min(0.5, r.speed * 0.017) : -r.lean * 0.12;
    this.pitch += (up - this.pitch) * (1 - Math.exp(-(r.grounded ? 16 : 5) * dt));
    this.roll += (across * 0.8 + lean - this.roll) * (1 - Math.exp(-13 * dt));
    const sled = r.ride === 'sledge';
    // Up at once, down softly.
    const need = r.grounded ? this.sunk(c, s) : Math.max(0, this.alps.field.drawn(r.at.x, r.at.z) - r.at.y);
    this.raised = Math.max(need, this.raised + (need - this.raised) * (1 - Math.exp(-12 * dt)));
    this.stand.copy(r.at).addScaledVector(r.normal, r.grounded ? (sled ? 0.05 : 0.045) : 0.03);
    this.stand.y += this.raised;
    this.skier.pose(
      {
        position: this.stand,
        yaw: r.yaw,
        pitch: this.pitch,
        roll: this.roll,
        steer: r.grounded ? r.lean : r.lean * 0.4,
        brake: r.braking ? 1 : 0,
        air: r.grounded ? 0 : 1,
        tuck: r.tucked || (r.speed > 30 && Math.abs(r.lean) < 0.25 && r.grounded) ? 1 : 0,
        pushPhase: r.pushPhase,
        trick: { pose: r.toLand > 0.2 && r.grab ? r.grab : Math.abs(r.flip) > 0.5 && r.toLand > 0.3 ? 'tuck' : null, spin: r.spin, flip: r.flip, roll: 0, board: 0 },
        speed: r.speed,
        kick: 0,
        dip: Math.min(0, r.dip),
        load: r.load,
        low: sled ? 0 : THREE.MathUtils.smoothstep(r.speed, 3, 13),
        deep: sled ? 0 : Math.min(1, r.load / 1.4) * 0.55,
        unweight: r.release,
        heel: sled ? r.heel : 0,
        jolt: r.jolt,
        cheer: this.state === 'finished' ? 3 : -1,
        time: this.time,
      },
      dt,
    );
    // The last word goes to the skis as they really lie: whatever is still under the snow comes up on top of it.
    const deep = this.skier.under(this.skier.ground);
    if (deep > 0 && deep < 1.2 && Math.abs(r.flip) < 0.6) this.skier.group.position.y += deep;
  }

  /** Everything the skis do to the snow. */
  private snow(dt: number) {
    const { rider: r, alps } = this;
    const sled = r.ride === 'sledge';
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const wide = sled ? 0.3 : 0.17 + Math.abs(r.lean) * 0.05;
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const x = r.at.x + c * wide * side;
      const z = r.at.z - s * wide * side;
      const t = this.tipWas[i]!;
      if (r.grounded && t.y > 0) alps.tracks.press(t.x, t.z, x, z, (sled ? 0.17 : 0.19) + r.skid * 0.5, 0.62 + Math.min(0.38, r.load * 0.4));
      t.set(x, r.grounded ? 1 : 0, z);
    }
    if (!r.grounded) return;
    const speed = r.speed;
    const edge = Math.max(Math.abs(r.lean) * THREE.MathUtils.smoothstep(speed, 5, 22), r.skid, r.braking ? Math.min(1, speed / 9) : 0);
    const out = r.braking && Math.abs(r.lean) < 0.25 ? 0 : -Math.sign(r.lean || 1);
    const { spray } = alps;
    const fx = r.vel.x;
    const fz = r.vel.z;
    const rate = (4 + 9 * THREE.MathUtils.smoothstep(speed, 14, 32) + edge * edge * 64 * Math.min(1.5, speed / 17)) * Math.min(1, speed / 9) * spray.density * (sled ? 1.25 : 1);
    this.trailDistance += rate * dt;
    while (this.trailDistance > 1) {
      this.trailDistance -= 1;
      const k = Math.random();
      const sideways = out || (Math.random() < 0.5 ? -1 : 1);
      // Thrown off the outside edges in a fan, up and away from the turn.
      const push = (1.4 + 6.2 * k) * edge * Math.min(1.35, speed / 17);
      const lift = (0.6 + 4.4 * Math.random()) * (0.18 + edge) * Math.min(1.25, speed / 17);
      const back = (Math.random() - 0.65) * 1.5;
      const ox = c * sideways * (0.25 + Math.random() * 0.25) + s * back;
      const oz = -s * sideways * (0.25 + Math.random() * 0.25) + c * back;
      const carry = 0.42 + Math.random() * 0.4;
      const clump = Math.random() < 0.55;
      spray.throw(
        r.at.x + ox, r.at.y + 0.06 + Math.random() * 0.12, r.at.z + oz,
        fx * carry + c * sideways * push, lift + r.vel.y * 0.6, fz * carry - s * sideways * push,
        clump ? 0.05 + Math.random() * 0.1 : 0.16 + Math.random() * (0.12 + 0.4 * edge),
        clump ? 0.35 + Math.random() * 0.45 : 0.32 + Math.random() * (0.35 + 0.4 * edge),
        clump ? 0.95 : 0.13 + 0.34 * edge * edge,
        clump ? 0.35 : 2.3, clump ? 0.7 : 2.1, clump ? 9.5 : 2.4, clump ? 1 : 0,
      );
    }
  }

  private react(e: RiderEvent) {
    const { rider: r, alps, view, audio, skier } = this;
    this.tell(e);
    switch (e.type) {
      case 'push':
        audio.push();
        break;
      case 'carve':
        this.score.keep(0.25 * e.power);
        if (e.power > 0.6) view.kick(0.25, 0.16);
        if (e.chain >= 3 && e.power > 0.5) this.emit('feed', this.score.add(`${e.chain} Linked Turns`, 25 * e.chain));
        break;
      case 'drift':
        audio.boost(0.35 + e.power * 0.5);
        view.kick(0.4 + e.power * 0.6, 0.25);
        this.score.keep(0.5 * e.power);
        alps.spray.burst(r.at.x, r.at.y + 0.1, r.at.z, 18 + e.power * 20, 4.4, 0.5, r.vel.x * 0.4, 0.8, r.vel.z * 0.4);
        if (e.power > 0.55) this.emit('feed', this.score.add(e.power > 0.9 ? 'Full Power Slide' : 'Power Slide', Math.round(e.power * 10) * 10, e.power > 0.9 ? 'good' : 'plain'));
        break;
      case 'burn':
        audio.boost(1);
        view.kick(0.9, 0.3);
        break;
      case 'jump':
        skier.play('pop', Math.min(1.4, e.power / 4.5));
        audio.jump();
        alps.spray.burst(r.at.x, r.at.y, r.at.z, 10, 2.2, 0.35, r.vel.x * 0.5, 0, r.vel.z * 0.5);
        break;
      case 'air':
        break;
      case 'land': {
        if (e.air < 0.18) break;
        const hard = Math.min(1.5, e.impact / 9);
        skier.play(e.quality > 0.75 && e.air > 1 ? 'stomp' : e.quality < 0.3 ? 'sloppy' : 'land', 0.4 + hard);
        audio.land(Math.min(1, e.impact / 13));
        if (e.air > 1.2) audio.stomp(Math.min(1, e.air / 2.6));
        view.kick(0.3 + hard, 0.3);
        alps.spray.burst(r.at.x, r.at.y + 0.1, r.at.z, 14 + hard * 46, 2.6 + hard * 4.4, 0.42 + hard * 0.42, r.vel.x * 0.55, 0.4, r.vel.z * 0.55);
        const combo = this.score.combo;
        for (const line of this.score.landed(e, r.ride === 'sledge')) {
          this.emit('feed', line);
          r.fill(Math.min(0.4, line.points / 1400));
        }
        // Stomp it and you ride away faster than you came in.
        if (e.quality > 0.8 && e.air > 0.7) r.shove(1.5 + Math.min(2.5, e.air), 0.9);
        if (this.score.combo > combo) this.tell({ type: 'chain', combo: this.score.combo });
        break;
      }
      case 'crash': {
        audio.crash();
        view.kick(2.4, 0.5);
        this.score.fell();
        r.rush *= 0.5;
        const v = r.vel.clone();
        const fast = Math.min(1, v.length() / 34);
        // Always thrown clear, never left lying against what they hit.
        if (e.why === 'landing') v.multiplyScalar(0.7).add(new THREE.Vector3((Math.random() - 0.5) * 3, 4 + fast * 3.5, 0));
        else if (e.why === 'slide') v.multiplyScalar(0.8).add(new THREE.Vector3((Math.random() - 0.5) * 4, 5.5, 0));
        else {
          const flat = Math.hypot(v.x, v.z) || 1;
          const away = (q: { x: number; z: number }) => Math.hypot(q.x - r.at.x, q.z - r.at.z);
          const near = alps.solids.near(r.at.x, r.at.z)?.reduce((a, q) => (away(q) < away(a) ? q : a));
          // Off whichever side of the trunk they were on.
          const off = near ? Math.sign((r.at.x - near.x) * -v.z + (r.at.z - near.z) * v.x) || 1 : Math.random() < 0.5 ? -1 : 1;
          const kick = 3.5 + fast * 4.5;
          v.set((v.x / flat) * (2 + fast * 7) - (v.z / flat) * off * kick, 5 + fast * 3.5, (v.z / flat) * (2 + fast * 7) + (v.x / flat) * off * kick);
        }
        skier.launch(v, new THREE.Vector3(-5 - fast * 6, Math.random() * 6 - 3, Math.random() * 6 - 3));
        alps.spray.burst(r.at.x, r.at.y + 0.5, r.at.z, 80, 7, 0.95, v.x * 0.4, 1.5, v.z * 0.4);
        this.sinceFall = 0;
        this.down = { stage: 'thrown', t: 0, flew: false, called: false, at: new THREE.Vector3(), time: 0, to: { ...this.safe }, speed: 11 };
        // Whatever was behind you is a good deal closer now.
        if (this.options.mode === 'freeride') alps.slide.gap = Math.min(alps.slide.gap, 24);
        this.go('crashed');
        break;
      }
      case 'bump':
        view.kick(0.7 + e.hard, 0.25);
        audio.knock();
        alps.spray.burst(r.at.x, r.at.y + 0.6, r.at.z, 16, 3, 0.45, r.vel.x * 0.5, 1, r.vel.z * 0.5);
        break;
      case 'close':
        audio.whoosh(e.side, 1 - e.metres / 1.6);
        r.fill(0.1);
        this.score.keep(0.35);
        if (this.time - this.closeCall > 1.2 && this.state === 'riding') {
          this.closeCall = this.time;
          this.emit('feed', this.score.add('Close Call', 50));
        }
        break;
    }
  }

  /** Does this count toward the dare? Free Ride only: everywhere else there is already something to do. */
  private tell(d: Deed) {
    if (this.options.mode !== 'freeride' || this.state !== 'riding') return;
    const got = this.dares.tell(d);
    if (!got) return;
    if (got === 'done') {
      this.rider.fill(1);
      this.audio.rating(2);
      this.emit('feed', this.score.add('Dare', 400, 'great'));
    }
    this.emit('objective', this.objective());
  }

  /** Golden feathers: a little rush each, and more for a whole line of them. */
  private gather() {
    const { rider: r, alps, audio } = this;
    const f = alps.feathers.take(r.at, this.was);
    if (!f) return;
    audio.coin(Math.min(8, f.count));
    alps.spray.burst(f.at.x, f.at.y, f.at.z, 5, 2, 0.35, r.vel.x * 0.8, 1, r.vel.z * 0.8);
    r.fill(0.045);
    this.score.keep(0.2);
    this.score.add('Feather', 20);
    if (!f.last) return;
    r.fill(0.25);
    audio.letter(4);
    this.emit('feed', this.score.add('Whole Line', 300, 'good'));
    this.tell({ type: 'line' });
  }

  /** Nobody is down, nothing is coming. */
  private upright() {
    this.down = null;
    this.alps.drift.hide();
    this.alps.slide.clear();
    this.eagle?.clear();
  }

  /** Thrown, buried, and then fetched. */
  private tumble(dt: number) {
    this.sinceFall += dt;
    const n = Math.max(1, Math.round(dt * 120));
    for (let i = 0; i < n; i++) this.skier.stepRagdoll(dt / n);
    const f = this.down;
    if (!f) return;
    f.t += dt;
    const { field, spray, drift, slide } = this.alps;
    const at = this.skier.centre;
    const endless = this.options.mode === 'endless';
    if (f.stage === 'thrown') {
      const high = at.y - field.drawn(at.x, at.z);
      if (high > 0.95) f.flew = true;
      if (Math.random() < dt * 22) spray.burst(at.x, at.y - 0.2, at.z, 5, 2.2, 0.5);
      if (!((f.flew && high < 0.6 && f.t > 0.3) || f.t > FALL)) return;
      // Head first into it.
      f.stage = 'buried';
      f.t = 0;
      drift.start();
      this.audio.land(1);
      this.view.kick(1.8, 0.4);
      spray.burst(at.x, at.y, at.z, 90, 6.5, 0.8, this.rider.vel.x * 0.18, 2, this.rider.vel.z * 0.18);
      return;
    }
    if (f.stage === 'buried') {
      this.skier.sink = Math.min(DEEP, f.t * 5);
      if (f.t < 0.42 || f.at.y === 0) {
        // Still ploughing in: the snow closes behind them.
        f.at.set(at.x, field.drawn(at.x, at.z), at.z);
        drift.settle(at.x, at.z, Math.min(1, f.t / 0.4));
        if (f.t < 0.2 && Math.random() < dt * 40) spray.burst(at.x, f.at.y + 0.2, at.z, 9, 3, 0.6);
        const yaw = this.view.facing;
        const x = at.x + Math.cos(yaw) * 1.15;
        const z = at.z - Math.sin(yaw) * 1.15;
        this.skier.leaveSki(this.stand.set(x, field.drawn(x, z) + 0.55, z), yaw + 0.5);
      } else drift.settle(f.at.x, f.at.z, 1);
      if (endless && f.t > 1) this.end();
      // It waits for the slide to go by.
      if (!f.called && f.t > 0.55 && !(slide.active && this.options.mode === 'freeride')) {
        // Across the picture from the open side, where you see it coming.
        const yaw = this.view.facing;
        const wing = Math.random() < 0.5 ? -1 : 1;
        f.called = this.eagle!.fetch(this.skier, endless ? 'taken' : 'player', 0, 1.35, new THREE.Vector3(Math.cos(yaw) * wing - Math.sin(yaw) * 0.55, 0, -Math.sin(yaw) * wing - Math.cos(yaw) * 0.55));
        if (f.called) this.audio.screech();
      }
      if (!endless && f.t > (f.called ? 4 : 5)) this.getUp();
      return;
    }
    // Snow falling off them all the way up.
    if (f.t < 1.2 && Math.random() < dt * 26) spray.burst(at.x, at.y - 0.3, at.z, 4, 0.8, 0.35, 0, -1, 0);
    if (!endless && f.t >= f.time) this.setDown();
  }

  /** The talons have closed. Out of the snow and away, to wherever they can ride again. */
  private lifted() {
    const f = this.down;
    if (!f || f.stage !== 'buried') return;
    const { field, spray, drift } = this.alps;
    f.stage = 'lifted';
    f.t = 0;
    this.skier.sink = 0;
    drift.burst();
    spray.burst(f.at.x, f.at.y + 0.3, f.at.z, 110, 6, 0.85, 0, 3.5, 0);
    this.view.kick(1.2, 0.35);
    this.audio.swing(0);
    if (this.options.mode === 'endless') return;
    // On down the hill where nobody is timing you. Back to where you were where they are.
    const back = this.options.mode === 'challenge' || this.options.mode === 'custom';
    const { yaw } = this.safe;
    let best = this.lane(this.safe);
    if (!back)
      for (const far of [24, 34, 14, 46]) {
        const p = this.lane({ x: f.at.x - Math.sin(yaw) * far, z: f.at.z - Math.cos(yaw) * far, yaw });
        best = p;
        if (this.open(p.x, p.z, p.yaw) > 34) break;
      }
    f.to = best;
    f.speed = back ? 11 : 17;
    const far = Math.hypot(best.x - f.at.x, best.z - f.at.z);
    f.time = back ? 1.9 : THREE.MathUtils.clamp((1.7 * far) / f.speed, 1.8, 2.8);
    this.eagle!.deliver(new THREE.Vector3(best.x, field.drawn(best.x, best.z) + 3.1, best.z), f.time, back ? 1 : 1.7);
  }

  /** Let go just above the snow, already moving. */
  private setDown() {
    const { rider: r, down: f } = this;
    const far = r.distance;
    r.drop(f!.to.x, f!.to.z, f!.to.yaw, f!.speed, 0.9);
    r.distance = far;
    this.down = null;
    this.skier.reset();
    this.skier.play('pop', 0.7);
    this.tipWas.forEach((t) => (t.y = 0));
    this.pitch = -0.1;
    this.roll = this.raised = 0;
    this.eagle!.release(f!.speed);
    this.slideIn = Math.max(this.slideIn, 14);
    this.emit('feed', { label: 'Talon Rescue', points: 0, tone: 'good' });
    this.go('riding');
  }

  /** Back on your feet at once, a little way up the hill, without waiting to be fetched. */
  private getUp() {
    if (this.options.mode === 'endless') return this.end();
    const { rider: r } = this;
    const safe = this.lane(this.safe);
    const far = r.distance;
    r.place(safe.x, safe.z, safe.yaw, 11);
    r.distance = far;
    this.eagle?.release(11);
    this.down = null;
    this.alps.drift.hide();
    this.alps.slide.stop();
    this.slideIn = Math.max(this.slideIn, 14);
    this.skier.reset();
    this.tipWas.forEach((t) => (t.y = 0));
    this.raised = 0;
    this.cut();
    this.fade = 0.9;
    this.go('riding');
  }

  /** 0..1: how close behind you it is. */
  private get danger() {
    const { slide } = this.alps;
    return slide.active ? THREE.MathUtils.clamp(1 - slide.gap / 85, 0.02, 1) : 0;
  }

  /** Now and then in free ride the slope lets go. Point them downhill, or go under. */
  private avalanche(dt: number) {
    const { rider: r } = this;
    const { slide } = this.alps;
    this.white = Math.max(0, this.white - dt * 0.9);
    if (!r.dead) slide.trail(r.at);
    const cruise = r.rule.cruise;
    // A little quicker than you ride hands off, and it never lets you get clean away before it is done.
    const pace = Math.max(cruise * (1.2 + 0.2 * Math.min(1, slide.age / 12)), slide.gap > 66 && slide.age > 5 ? r.speed + 1 : 0);
    if (!slide.active) {
      slide.step(dt, r, pace);
      if (this.state !== 'riding' || (this.slideIn -= dt) > 0 || !r.grounded || r.speed < 9 || r.at.z < LAKE_Z + 800) return;
      slide.start(r.at, r.yaw, SLIDE_FROM);
      this.slideIn = 45 + Math.random() * 30;
      this.audio.avalancheStart();
      this.view.kick(1.5, 0.9);
      this.emit('feed', { label: 'Avalanche', points: 0, tone: 'bad' });
      this.emit('objective', this.objective());
      return;
    }
    slide.step(dt, r, pace);
    const loose = slide.age > 2.4;
    if (loose) slide.gap += ((r.dead ? 0 : r.speed) - pace) * dt;
    // Show them what is coming, once, and only with nothing to hit while they look.
    if (!this.glanced && slide.age > 3.1 && !r.dead && r.grounded) {
      this.glanced = true;
      if (this.open(r.at.x, r.at.z, Math.atan2(-r.vel.x, -r.vel.z)) > 46) this.glance = 1.05;
    }
    if (slide.gap < 40 && Math.random() < dt * 5) this.view.kick(0.5 * (1 - slide.gap / 40), 0.3);
    if (slide.gap <= 1.5) {
      this.audio.avalancheImpact();
      slide.engulf(r.dead ? this.skier.centre : r.at, pace);
      this.white = 0.75;
      if (!r.dead) {
        r.dead = true;
        this.react({ type: 'crash', why: 'slide' });
      }
      this.emit('objective', this.objective());
      return;
    }
    if (r.dead) return;
    // It is a rush, having it right there.
    if (slide.gap < 30) r.fill(dt * 0.1);
    if (slide.age < SLIDE_FOR && r.at.z > LAKE_Z + 250) return;
    slide.stop();
    r.fill(1);
    this.audio.escaped();
    this.emit('feed', this.score.add('Outran the Avalanche', 800, 'great'));
    this.emit('objective', this.objective());
  }

  /** Metres of open snow ahead of here, up to 60. */
  private open(x: number, z: number, yaw: number) {
    const ax = -Math.sin(yaw);
    const az = -Math.cos(yaw);
    for (let d = 0; d <= 60; d += 2) {
      const px = x + ax * d;
      const pz = z + az * d;
      // Wider further out, where the turn has yet to be made.
      const room = 1.6 + d * 0.025;
      if (this.alps.solids.near(px, pz)?.some((s) => !s.off && Math.hypot(s.x - px, s.z - pz) < s.r + room)) return d;
    }
    return 60;
  }

  /** The clearest way on from close by, so getting up never means hitting the same tree again. */
  private lane(from: { x: number; z: number; yaw: number }) {
    const { field } = this.alps;
    const y = field.base(from.x, from.z);
    let best = from;
    let most = -Infinity;
    for (const side of [0, -5, 5, -10, 10, -17, 17, -26, 26])
      for (const turn of [0, -0.25, 0.25, -0.5, 0.5]) {
        const x = from.x + Math.cos(from.yaw) * side;
        const z = from.z - Math.sin(from.yaw) * side;
        if (Math.abs(field.base(x, z) - y) > 3 + Math.abs(side) * 0.5) continue;
        const worth = this.open(x, z, from.yaw + turn) - Math.abs(side) * 0.7 - Math.abs(turn) * 16;
        if (worth > most) {
          most = worth;
          best = { x, z, yaw: from.yaw + turn };
        }
      }
    return best;
  }

  /** What the run is about: gates, clocks, the slide behind you. */
  private rules(dt: number) {
    const { rider: r, course, options: o } = this;
    this.runTime += this.state === 'riding' ? dt : 0;
    this.score.step(dt, !r.grounded);
    const kmh = r.speed * 3.6;
    this.topSpeed = Math.max(this.topSpeed, kmh);
    this.lowest = Math.min(this.lowest, r.at.y);
    if (r.grounded && r.rock < 0.2 && (this.safe.t += dt) > 1.4) this.safe = { x: r.at.x, z: r.at.z, yaw: Math.atan2(-r.vel.x, -r.vel.z), t: 0 };
    if (o.mode === 'freeride') {
      this.tell({ type: 'fast', kmh, dt });
      if (this.dares.step(dt)) this.emit('objective', this.objective());
    }
    this.gather();
    if (kmh > 125 && r.grounded) {
      if ((this.flatOut += dt) > 3) {
        this.flatOut = -5;
        this.emit('feed', this.score.add('Flat Out', 120, 'good'));
      }
    } else if (this.flatOut > 0) this.flatOut = 0;

    const hit = course.pass(this.was, r.at);
    if (hit) {
      if (hit === 'done') {
        this.audio.gate(course.next);
        this.emit('feed', o.mode === 'freeride' ? this.score.add('Checkpoint', 250, 'good') : { label: `Gate ${course.next}`, points: 0, tone: 'good' });
      } else if (o.mode === 'challenge' || o.mode === 'custom') {
        this.missed++;
        this.penalty += 3;
        this.emit('feed', { label: 'Missed Gate  +3 s', points: 0, tone: 'bad' });
      }
      this.emit('objective', this.objective());
      if (!course.target) return this.end();
    }
    this.unearth(dt);
    if (o.mode === 'freestyle' && this.runTime >= 120 && r.grounded) return this.end();
    if (course.info?.kind === 'points' && this.runTime >= this.limit && r.grounded) return this.end();
    if (o.mode === 'endless') this.chase(dt);
    else if (r.at.z < LAKE_Z - 60 && (r.speed < 9 || r.at.z < LAKE_Z - 420)) {
      if (o.mode === 'freeride' || o.mode === 'custom') return this.end();
      this.lap();
    }
    // Sitting still off the end of the run is a finish too.
    this.stopped = r.speed < 1.2 && r.at.y < this.alps.field.lake + 60 ? this.stopped + dt : 0;
    if (this.stopped > 2.5) this.end();
  }

  /** Riding over a pulse breaks the snow open. What comes out is anybody's guess. */
  private unearth(dt: number) {
    const { rider: r, alps, audio, score, view } = this;
    if (this.escort > 0 && (this.escort -= dt) <= 0) score.favour = 1;

    const spot = alps.buried.dig(r.at);
    if (!spot) return;
    const { x, y, z } = spot.at;
    const seen = { ...this.progress.buried };
    seen[spot.find] = (seen[spot.find] ?? 0) + 1;
    this.progress = { ...this.progress, buried: seen };
    this.emit('progress', this.progress);
    r.fill(0.5);
    this.tell({ type: 'dug' });
    alps.spray.burst(x, y + 0.2, z, 70, 7.5, 0.8, r.vel.x * 0.75, 3.5, r.vel.z * 0.75);
    view.kick(1.1, 0.3);
    switch (spot.find) {
      case 'cache':
        audio.coin(3);
        this.emit('feed', score.add('Buried Cache', 400, 'good'));
        break;
      case 'feather':
        audio.talon();
        this.emit('feed', score.add('Golden Feather', 1200, 'good'));
        break;
      case 'talon':
        audio.screech();
        view.kick(1.8, 0.5);
        alps.spray.burst(x, y, z, 120, 9, 1.2, r.vel.x * 0.5, 8, r.vel.z * 0.5);
        this.eagle?.burst(spot.at, 15);
        this.escort = 15;
        this.emit('feed', score.add('The Talon Wakes', 500, 'good'));
        score.favour = 2;
        break;
    }
  }

  private get limit() {
    return this.course.info?.id === 'village-drop' ? 60 : 90;
  }

  /** Lost in the white, and out again at the top. */
  private lap() {
    if (this.white > 0) return;
    const r = this.rider;
    this.white = 1;
    const speed = Math.max(14, r.speed * 0.8);
    this.lapped += Math.max(0, this.startY - r.at.y);
    const d = this.options.mode === 'endless' ? DROPS['alpine-peaks'] : DROPS[this.options.region];
    const x = along(d.z) + d.off + (Math.random() - 0.5) * 50;
    const far = r.distance;
    r.place(x, d.z, this.course.start({ region: 'alpine-peaks' }).yaw, speed);
    r.distance = far;
    this.startY = r.at.y;
    const gap = Math.max(this.alps.slide.gap, 70);
    this.alps.slide.clear();
    this.alps.slide.gap = gap;
    this.alps.feathers.reset(true);
    this.tipWas.forEach((t) => (t.y = 0));
    this.cut();
  }

  /** The slide behind you in Endless. It never tires and it is always a little faster than last time. */
  private chase(dt: number) {
    const { rider: r } = this;
    this.white = Math.max(0, this.white - dt * 0.9);
    const hard = { relaxed: 0.82, normal: 1, expert: 1.12, extreme: 1.25 }[this.options.intensity];
    const pace = Math.min(27, 11 + this.runTime * 0.055) * hard;
    const { slide } = this.alps;
    slide.active = true;
    slide.age = Math.max(slide.age, 9); // long since broken loose
    slide.gap = Math.min(125, slide.gap + (r.speed - pace) * dt);
    slide.trail(r.at);
    slide.step(dt, r, pace);
    if (r.at.z < LAKE_Z + 120) this.lap();
    if (slide.gap <= 1.5) {
      this.audio.avalancheImpact();
      slide.engulf(r.at, pace);
      this.white = 0.7;
      this.react({ type: 'crash', why: 'slide' });
      r.dead = true;
      return;
    }
  }

  /** What this run comes to, as it stands. */
  private tally() {
    const { rider: r, course, options: o } = this;
    const time = o.mode === 'custom' ? hundredths(this.runTime + this.penalty) : this.runTime + this.penalty;
    const info = course.info;
    let medal: 0 | 1 | 2 | 3 = 0;
    const map = o.mode === 'custom' ? o.map : undefined;
    const clean = !!map && !course.target && !this.missed;
    if (map?.time && o.mapId && !course.target) for (const i of [0, 1, 2] as const) if (time <= medalTimesOf(map)[i]!) medal = (i + 1) as 1 | 2 | 3;
    if (info) for (const i of [0, 1, 2] as const) if (info.kind === 'gates' ? !course.target && time <= info.medals[i]! : this.score.points >= info.medals[i]!) medal = (i + 1) as 1 | 2 | 3;
    return bank(
      this.progress,
      { mode: o.mode, ...(info ? { challenge: info.id } : {}), points: this.score.points, distance: r.distance, descent: this.descent, topSpeed: this.topSpeed, bestTrick: this.score.best, biggestAir: this.score.biggestAir, time, medal, ...(map ? { clean, missed: this.missed + course.marks.length - course.next } : {}) },
      o.mode,
      map && o.mapId,
    );
  }

  private end() {
    if (this.sinceEnd >= 0) return;
    this.sinceEnd = 0;
    const result = this.tally();
    this.progress = result.after;
    this.store();
    this.go('finished');
    if (result.medal) this.audio.rating(result.medal + 1);
    else this.audio.escaped();
    this.emit('objective', null);
    this.emit('progress', this.progress);
    this.emit('result', result);
  }

  private get descent() {
    return this.lapped + Math.max(0, this.startY - this.lowest);
  }

  private spot = new THREE.Vector3();

  private tick() {
    const { rider: r, course, options: o, score } = this;
    const kmh = r.dead ? 0 : r.speed * 3.6;
    const buried = o.mode === 'challenge' || o.mode === 'custom' ? null : this.alps.buried.ahead(r.at);
    const target = buried ? { at: buried } : course.target;
    let marker: AlpineTick['marker'] = null;
    if (target) {
      const cam = this.view.camera;
      const p = this.spot.copy(target.at);
      p.y += buried ? 2.4 : 4.2;
      const metres = Math.hypot(target.at.x - r.at.x, target.at.y - r.at.y, target.at.z - r.at.z);
      const v = p.clone().applyMatrix4(cam.matrixWorldInverse);
      const behind = v.z > -0.5;
      p.project(cam);
      let x = p.x * 0.5 + 0.5;
      let y = 0.5 - p.y * 0.5;
      if (behind) {
        x = v.x > 0 ? 1.2 : -0.2;
        y = 0.6;
      }
      const edge = behind || x < 0.06 || x > 0.94 || y < 0.12 || y > 0.86;
      marker = { x: THREE.MathUtils.clamp(x, 0.06, 0.94), y: THREE.MathUtils.clamp(y, 0.12, 0.86), metres, edge, signal: !!buried };
    }
    const info = course.info;
    const clock = o.mode === 'freestyle' ? Math.max(0, 120 - this.runTime) : info ? (info.kind === 'gates' ? this.runTime + this.penalty : Math.max(0, this.limit - this.runTime)) : o.mode === 'custom' ? this.runTime + this.penalty : null;
    const trick = r.grounded || r.dead ? '' : r.grab ? { mute: 'Mute', tail: 'Tail', safety: 'Safety', spread: 'Spread Eagle', superman: 'Superman', nohands: 'No Hander' }[r.grab] : Math.abs(r.flip) > 1.2 ? (r.flip < 0 ? 'Front Flip' : 'Back Flip') : Math.abs(r.spin) > 1.2 ? `${Math.max(1, Math.round(Math.abs(r.spin) / Math.PI)) * 180}` : '';
    this.emit('tick', {
      kmh,
      arc: Math.min(1, kmh / 200),
      rush: r.rush,
      way: r.burning ? 'boost' : r.drifting ? 'slide' : r.braking ? 'brake' : r.tucked ? 'tuck' : r.pushPhase >= 0 ? 'push' : 'cruise',
      points: score.points,
      combo: score.combo,
      comboLeft: score.combo > 1 ? score.left : 0,
      airborne: !r.grounded,
      air: r.grounded ? 0 : r.airTime,
      trick,
      altitude: r.at.y,
      descent: this.descent,
      distance: r.distance,
      clock,
      marker,
      progress: course.marks.length ? [course.next, course.marks.length] : null,
      danger: this.danger,
      slide: this.danger > 0 && !r.dead ? Math.max(0, this.alps.slide.gap) : null,
      ride: r.ride,
    });
  }

  private sound(input: RiderInput) {
    const r = this.rider;
    this.audio.update({
      speed: r.speed * 1.25,
      grounded: r.grounded && !r.dead,
      carve: Math.abs(r.lean),
      skid: r.skid,
      snow: r.rock > 0.4 ? 'ice' : 'powder',
      chatter: r.rock,
      braking: r.braking,
      active: !r.dead && this.state !== 'finished',
      danger: this.danger,
      tunnel: 0,
      raging: false,
      slow: 1,
      surfing: false,
      eyes: false,
      sledge: r.ride === 'sledge',
      heel: Math.abs(r.heel) * (input.brake ? 1 : 0.3),
    });
  }

  resize() {
    this.resizing = false;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (this.state === 'off' && !this.ownsRenderer) return;
    const dpr = Math.min(window.devicePixelRatio || 1, LEVELS[this.level].dpr);
    // Developed a little finer than it was drawn, and stretched to the screen by the browser, which does that for nothing.
    const out = dpr * Math.min(1, this.pace.scale + 0.14);
    this.renderer.setSize(Math.round(w * out), Math.round(h * out), false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    const k = dpr * this.pace.scale;
    this.size.set(Math.round(w * k), Math.round(h * k));
    this.screen.size(this.size.x, this.size.y);
    this.screen.look.crisp = THREE.MathUtils.clamp((1 - this.pace.scale) * 2.2, 0, 0.6);
    this.view.camera.aspect = w / h;
    this.view.camera.updateProjectionMatrix();
  }
}
