import * as THREE from 'three';
import { LAPSE, SETTLE, slideShape } from '../steer';
import type { Field } from './field';
import type { AlpineRide, Intensity } from './types';

export interface RiderInput {
  /** -1 left .. 1 right. */
  steer: number;
  tuck: boolean;
  brake: boolean;
  jump: boolean;
  /** Burn what is in the rush meter. */
  boost: boolean;
  /** Spin the way you steer, flip 1 forward / -1 back, grab. Only read in the air, but always the keys as they are. */
  flip: number;
  grab: number;
}

export type RiderEvent =
  | { type: 'jump'; power: number }
  | { type: 'air' }
  | { type: 'push' }
  | { type: 'carve'; power: number; chain: number }
  | { type: 'drift'; power: number }
  | { type: 'burn' }
  | { type: 'land'; impact: number; air: number; spin: number; flip: number; grab: number; grabs: string[]; quality: number; switch: boolean; drop: number; length: number }
  | { type: 'crash'; why: 'tree' | 'rock' | 'landing' | 'wall' | 'slide' }
  | { type: 'bump'; hard: number }
  | { type: 'close'; side: number; metres: number };

export interface Solid {
  x: number;
  y: number;
  z: number;
  r: number;
  tall: number;
  kind: 'tree' | 'rock' | 'wall';
  /** Not there on this map. */
  off?: boolean;
}

/**
 * How hard the mountain pulls, m/s². Heavier than the real thing: seen on a screen, real falls look like floating. The
 * races pull harder still, but the jumps out here are bigger and want time for a trick.
 */
const G = 15.5;
/** Radius the skis bend into when laid on edge. */
const SIDECUT = 13;
/** How hard the edges can turn you, m/s²: gripping, and thrown sideways. A slide always turns tighter than an edge. */
const HOLD = 41;
const HOLD_DRIFT = 62;
const BRAKE = 17;
/** Speed a fully sideways ski burns off, m/s². */
const SCRUB = 13;
const POP = 5.6;
const POP_LIP = 6.8;
/** Seconds a jump goes on lifting while the button stays down, and how hard. */
const HANG = 0.2;
const LIFT = 16;
/** A press just before landing, or just after leaving a lip, still counts. */
const EARLY = 0.14;
const LATE = 0.1;
/** Seconds of hard turning for a full charge, and of sliding for one. */
const CARVE_TIME = 0.95;
const DRIFT_TIME = 1.1;
/** Above this, pushing with the poles is useless and forward means tuck. */
const PUSH_LIMIT = 24;
/** A full rush meter burns this long. */
const BURN = 2.8;
const BUCKET = 16;
const TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
const clamp = THREE.MathUtils.clamp;
const step01 = THREE.MathUtils.smoothstep;

/** How each difficulty changes the riding itself, not just the speed. */
export const HARDNESS: Record<Intensity, { pull: number; drag: number; grip: number; help: number; jolt: number; crash: number; fall: number; /** Hands off, you settle at about this, m/s. */ cruise: number; /** Tucked, at about this. */ top: number }> = {
  // drag is half of air density x frontal area x drag coefficient over mass: 0.0040 is a grown skier standing up in ski clothes.
  relaxed: { pull: 0.94, drag: 0.0045, grip: 1.12, help: 1.6, jolt: 36, crash: 1.35, fall: 2, cruise: 16, top: 29 },
  normal: { pull: 1, drag: 0.0036, grip: 1, help: 1.2, jolt: 31, crash: 1.1, fall: 1.6, cruise: 21, top: 37 },
  expert: { pull: 1.06, drag: 0.0032, grip: 0.96, help: 0.55, jolt: 24, crash: 0.85, fall: 1, cruise: 26, top: 44 },
  extreme: { pull: 1.14, drag: 0.0028, grip: 0.92, help: 0.2, jolt: 20, crash: 0.72, fall: 0.8, cruise: 31, top: 52 },
};

/** Things you can hit, found by where they stand. */
export class Solids {
  private cells = new Map<number, Solid[]>();
  add(s: Solid) {
    const reach = s.r + 1;
    for (let x = Math.floor((s.x - reach) / BUCKET); x <= Math.floor((s.x + reach) / BUCKET); x++)
      for (let z = Math.floor((s.z - reach) / BUCKET); z <= Math.floor((s.z + reach) / BUCKET); z++) {
        const k = x * 8192 + z;
        const at = this.cells.get(k);
        if (at) at.push(s);
        else this.cells.set(k, [s]);
      }
  }
  /** Take away everything `which` says yes to. */
  drop(which: Set<Solid>) {
    for (const [k, at] of this.cells) {
      const left = at.filter((s) => !which.has(s));
      if (left.length !== at.length) this.cells.set(k, left);
    }
  }
  near(x: number, z: number): Solid[] | undefined {
    return this.cells.get(Math.floor(x / BUCKET) * 8192 + Math.floor(z / BUCKET));
  }
}

/** One rider on open snow, on skis or a sledge. Faces -z at yaw 0, +x is their right. */
export class Rider {
  readonly at = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  readonly normal = new THREE.Vector3(0, 1, 0);
  yaw = 0;
  grounded = true;
  dead = false;
  ride: AlpineRide = 'skis';
  rule = HARDNESS.normal;
  /** -1..1: how far over the edges are, a beat behind the stick. */
  lean = 0;
  /** 0..1: skis across the direction of travel, throwing snow. */
  skid = 0;
  /** Sideways g through the turn. */
  load = 0;
  release = 0;
  braking = false;
  tucked = false;
  pushPhase = -1;
  /** The speed you are holding, m/s. Tuck or brake to pick another; left alone it eases back to an easy cruise. */
  pace = 20;
  /** Tails thrown out on purpose, loading up a shove. */
  drifting = false;
  /** Which side the tails were last out on: 1 turning right, -1 left. */
  private slideSide = 0;
  /** How far the skis point off the way you are going, radians, right positive. */
  private swing = 0;
  /** How fast the slide is bending the path, rad/s. */
  private bend = 0;
  private settle = 0;
  /** 0..1 of that shove, or of the one waiting at the end of a clean turn. */
  charge = 0;
  private carveSide = 0;
  private carveChain = 0;
  private sinceCarve = 9;
  private sinceTurn = 9;
  /** Seconds left of extra top speed after a shove. */
  private kick = 0;
  /** 0..1 in the rush meter. Filled by riding with style, burned for speed. */
  rush = 0.5;
  burning = false;
  private buffer = 0;
  private hang = 0;
  private jumped = false;
  private snowTime = 0;
  /** Knees: below 0 while they soak something up. */
  dip = 0;
  private dipVel = 0;
  airTime = 0;
  /** Turned since take-off, radians. */
  spin = 0;
  flip = 0;
  private spinVel = 0;
  private flipVel = 0;
  grab: '' | 'mute' | 'tail' | 'safety' | 'spread' | 'superman' | 'nohands' = '';
  private grabTime = 0;
  private grabs: string[] = [];
  private grabHeld = 0;
  /** What was held when you left the snow. It means nothing up there until you let go and press again. */
  private heldSteer = 0;
  private heldFlip = 0;
  private from = new THREE.Vector3();
  /** Seconds until the snow, while in the air. */
  toLand = 9;
  private look = 0;
  rock = 0;
  distance = 0;
  heel = 0;
  jolt = 0;
  private passed = new Map<Solid, number>();
  private clock = 0;
  private jumpWas = false;
  private n2 = new THREE.Vector3();
  private t = new THREE.Vector3();
  private lat = new THREE.Vector3();

  constructor(private field: Field, private solids: Solids) {}

  get speed() {
    return this.vel.length();
  }

  place(x: number, z: number, yaw: number, speed: number) {
    this.at.set(x, this.field.height(x, z), z);
    this.field.normal(x, z, this.normal, 1);
    this.yaw = yaw;
    this.vel.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.vel.addScaledVector(this.normal, -this.vel.dot(this.normal)).setLength(speed || 0.001);
    this.grounded = true;
    this.dead = false;
    this.pace = Math.max(speed, this.rule.cruise * 0.8);
    this.drifting = this.burning = this.jumped = false;
    this.charge = this.carveSide = this.carveChain = this.kick = this.buffer = this.hang = this.snowTime = this.slideSide = this.swing = this.bend = this.settle = 0;
    this.sinceCarve = this.sinceTurn = 9;
    this.lean = this.skid = this.load = this.release = this.dip = this.dipVel = this.airTime = this.spin = this.flip = this.spinVel = this.flipVel = this.heldSteer = this.heldFlip = this.rock = this.heel = this.jolt = 0;
    this.grab = '';
    this.pushPhase = -1;
    this.jumpWas = false;
    this.passed.clear();
  }

  /** Let go of `high` metres above the snow, moving. */
  drop(x: number, z: number, yaw: number, speed: number, high: number) {
    this.place(x, z, yaw, speed);
    this.takeOff([], high);
  }

  step(dt: number, input: RiderInput, out: RiderEvent[]) {
    if (this.dead) return;
    this.clock += dt;
    this.dipVel += (-this.dip * 190 - this.dipVel * 17) * dt;
    this.dip = Math.min(0.06, Math.max(-0.42, this.dip + this.dipVel * dt));
    this.jolt = Math.max(0, this.jolt - dt * 3);
    this.buffer = input.jump && !this.jumpWas ? EARLY : Math.max(0, this.buffer - dt);
    this.jumpWas = input.jump;
    this.kick = Math.max(0, this.kick - dt);
    const burn = input.boost && !(this.grounded && input.brake) && this.rush > (this.burning ? 0 : 0.08);
    if (burn && !this.burning) out.push({ type: 'burn' });
    this.burning = burn;
    if (burn) this.rush = Math.max(0, this.rush - dt / BURN);
    if (this.grounded) this.slide(dt, input, out);
    else this.fly(dt, input, out);
    if (!this.dead) this.hit(out);
    this.distance += Math.hypot(this.vel.x, this.vel.z) * dt;
  }

  private slide(dt: number, input: RiderInput, out: RiderEvent[]) {
    const sled = this.ride === 'sledge';
    const { field, vel, at, normal: n, rule } = this;
    const speed = vel.length();
    this.snowTime += dt;
    this.throwSideways(dt, input, speed, out);
    this.braking = input.brake && !this.drifting && speed > 0.6;

    // The knees roll the skis from edge to edge, and let go of an edge faster than they set one.
    const was = this.lean;
    const letting = Math.abs(input.steer) < Math.abs(was) || input.steer * was < 0;
    const roll = (sled ? 4.5 : 8) * (letting ? 2.2 : 1) * dt;
    this.lean += clamp(input.steer - was, -roll, roll);
    if (Math.sign(was) !== Math.sign(this.lean) && speed > 8) {
      this.release = 1;
      // The skis were bent like springs. Letting go of the turn throws you up and over to the other side.
      this.dipVel += Math.min(1.7, this.load * 1.4);
    }
    this.release = Math.max(0, this.release - dt * 3.2);
    this.heel = sled ? (input.brake ? input.steer || 0.01 : input.steer * 0.6) : 0;

    // Turning. A ski on edge draws an arc set by its sidecut and how far it is tipped, up to what the legs can hold, so
    // the faster you go the wider the turn. Slow skis are swung round under you instead.
    const edge = Math.abs(this.lean);
    const loose = 1 - this.rock * 0.5;
    const hold = (sled ? 30 : HOLD) * rule.grip * loose;
    const arc = Math.min(hold / Math.max(speed, 5), speed / ((sled ? 19 : SIDECUT) * Math.max(0.36, Math.cos(edge * 1.2))));
    const pivot = (sled ? 1.9 : 2.5) / (1 + (speed / 9) ** 2);
    const most = this.braking ? 1.8 : Math.max(arc, pivot) * (input.tuck ? 0.74 : 1);
    let turn = this.lean * most * Math.min(1, speed / 2.5 + 0.35);
    const going = Math.atan2(-vel.x, -vel.z);
    const sliding = this.drifting || this.settle > 0;
    if (sliding) {
      // The slide bends your path itself, and the skis just hang out behind it. It goes where the stick says. For a moment
      // after you let go it is the same thing with the tails coming home, so nothing flings you.
      if (!this.drifting) this.settle -= dt;
      const { out: hang, bend } = slideShape(input.steer, hold / Math.max(speed, 5), this.slideSide, this.sinceTurn);
      const most = (HOLD_DRIFT * rule.grip * loose) / Math.max(6, speed);
      this.swing += this.drifting ? (hang * (sled ? 1.1 : 1) - this.swing) * (1 - Math.exp(-9 * dt)) : -this.swing * (1 - Math.exp(-13 * dt));
      this.bend += (clamp(bend * (sled ? 0.88 : 1), -most, most) - this.bend) * (1 - Math.exp(-16 * dt));
      turn = this.bend;
      const c = Math.cos(turn * dt);
      const s = Math.sin(turn * dt);
      vel.set(vel.x * c - vel.z * s, vel.y, vel.z * c + vel.x * s);
      this.yaw = going - turn * dt - this.swing;
    } else this.yaw -= turn * dt;
    const steep = Math.hypot(n.x, n.z);
    // Hands off, you keep the line you picked, then the skis slowly find their own way down the hill.
    if (!input.brake && steep > 0.08) this.yaw += wrap(Math.atan2(-n.x, -n.z) - this.yaw) * (1 - Math.abs(input.steer)) * clamp((this.sinceTurn - 0.35) / 1.1, 0, 1) * Math.min(0.75, steep * 2) * dt;

    // Gravity along the slope.
    const g = G * rule.pull;
    vel.x += n.x * n.y * g * dt;
    vel.z += n.z * n.y * g * dt;
    vel.y += (n.y * n.y - 1) * g * dt;
    vel.addScaledVector(n, -vel.dot(n));

    // Split into along the skis and across them.
    const t = this.t.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    t.addScaledVector(n, -t.dot(n)).normalize();
    let along = vel.dot(t);
    const lat = this.lat.copy(vel).addScaledVector(t, -along);
    const side = lat.length();
    let slip = 0;
    if (along > 0.5) {
      // The edges bite: they swing you round to where the skis point, as hard as the snow allows, and keep your speed.
      const flat = Math.hypot(along, side);
      slip = Math.atan2(side, along);
      const track = this.braking ? 7 : sled ? 6.5 : 26;
      const bite = ((hold * 1.12) / Math.max(6, flat)) * dt;
      if (!sliding) slip -= Math.min(slip * (1 - Math.exp(-track * dt)), bite);
      // Skis pointing one way and going another is a skid, and the snow takes speed for it.
      const scrub = this.braking ? 0 : SCRUB * Math.sin(Math.max(0, slip - 0.12)) * (this.drifting ? 0.4 : sled ? 0.6 : 1) * Math.min(1, flat / 18);
      const left = Math.max(0, flat - scrub * dt);
      along = left * Math.cos(slip);
      if (side > 1e-5) lat.multiplyScalar((left * Math.sin(slip)) / side);
    } else lat.multiplyScalar(Math.exp(-9 * dt));
    this.skid += (clamp((slip - 0.1) / 0.55, 0, 1) - this.skid) * (1 - Math.exp(-14 * dt));
    this.load += ((Math.abs(turn) * speed) / 30 - this.load) * (1 - Math.exp(-9 * dt));

    // What slows you down.
    this.rock += (step01(field.maskAt(at.x, at.z, 1), 0.45, 0.75) - this.rock) * (1 - Math.exp(-6 * dt));
    let slow = 0.42 + along * along * rule.drag * (sled ? 0.92 : 1) * (this.tucked ? 0.5 : 1) + this.load * this.load * 0.4 + this.rock * (3 + along * 0.22);
    if (this.braking) slow += (sled ? 11 : BRAKE) * Math.min(1, speed / 4);

    // The poles first, then down into a tuck.
    along += this.pole(dt, input, along, steep, out) * dt;
    this.tucked = input.tuck && !input.brake && this.pushPhase < 0 && Math.abs(this.lean) < 0.75;
    if (this.tucked) along += 2.6 * dt;
    if (this.burning) along += 11 * dt;
    along += this.carve(dt, input.steer, speed, out);

    // Holding a speed: a skier checks it all the time without thinking. Tuck and you stop checking.
    if (input.brake) this.pace = Math.max(4, Math.min(this.pace, along));
    else if (this.tucked || this.burning) this.pace = Math.max(this.pace, Math.min(along, rule.top + 1));
    else this.pace += clamp(rule.cruise - this.pace, -2.4 * dt, 1.7 * dt);
    const limit = (input.tuck || this.burning ? Math.max(rule.top, this.pace) : this.pace) + (this.burning ? 12 : 0) + (this.kick > 0 ? 9 : 0);
    const over = along - limit;
    if (over > 0) slow += over * 0.9 + over * over * 0.14;
    along = Math.sign(along) * Math.max(0, Math.abs(along) - slow * dt);
    vel.copy(t).multiplyScalar(along).add(lat);

    if (this.buffer > 0 && this.snowTime > 0.1) {
      const lip = field.onLip(at.x, at.z);
      this.takeOff(out, 0.05);
      this.pop(out, lip ? POP_LIP * Math.min(1, 0.5 + speed / 48) : POP);
      return;
    }

    at.addScaledVector(vel, dt);
    const ground = field.height(at.x, at.z);
    const n2 = field.normal(at.x, at.z, this.n2, 0.9);
    // Is the snow falling away from you, or coming up to meet you?
    const away = vel.dot(n2);
    if (away > 0.02 && ((speed > 6 && field.onLip(at.x, at.z)) || this.leaves())) {
      this.takeOff(out, 0);
      return;
    }
    if (away < -0.12) this.dipVel += away * 1.1;
    if (sled && away < -0.5) this.jolt = Math.min(1, this.jolt - away * 0.5);
    at.y = ground;
    n.lerp(n2, 1 - Math.exp(-26 * dt)).normalize();
    vel.addScaledVector(n2, -away);
    // Turning into something steeper than you can climb simply stops you.
    if (along < 0.2 && steep > 0.1 && !input.brake) this.yaw += wrap(Math.atan2(-n.x, -n.z) - this.yaw) * (1 - Math.exp(-2.2 * dt));
  }

  /** A shove forward, along the snow or through the air, and a moment of being allowed to keep it. */
  shove(by: number, seconds: number) {
    const v = this.vel.length();
    if (v > 1) this.vel.multiplyScalar((v + by) / v);
    this.kick = Math.max(this.kick, seconds);
    this.pace = Math.max(this.pace, Math.min(v + by, this.rule.top));
  }

  fill(by: number) {
    this.rush = clamp(this.rush + by, 0, 1);
  }

  /** Brake through a turn: the tails break loose and the edges load. Let go and they fire you out. Held in a straight line it only brakes. */
  private throwSideways(dt: number, input: RiderInput, speed: number, out: RiderEvent[]) {
    this.sinceTurn = Math.abs(input.steer) > 0.2 ? 0 : this.sinceTurn + dt;
    if (input.brake && speed > (this.drifting ? 7 : 9) && (this.drifting ? this.sinceTurn < LAPSE : Math.abs(input.steer) > 0.2)) {
      if (!this.drifting) {
        this.charge = 0;
        this.bend = this.lean * Math.min((HOLD * this.rule.grip) / Math.max(speed, 5), 2);
        this.swing = clamp(wrap(Math.atan2(-this.vel.x, -this.vel.z) - this.yaw), -0.6, 0.6);
        this.dipVel += 0.9;
      }
      this.drifting = true;
      if (Math.abs(input.steer) > 0.1) this.slideSide = Math.sign(input.steer);
      this.charge = Math.min(1, this.charge + (dt / DRIFT_TIME) * (0.5 + Math.abs(input.steer) * 0.5));
      return;
    }
    if (!this.drifting) return;
    this.drifting = false;
    this.settle = SETTLE;
    const power = this.charge;
    this.charge = 0;
    // Still on the brake: they want to stop, not to be fired out.
    if (power < 0.28 || input.brake) return;
    this.shove(2.5 + 8 * power, 0.5 + power);
    this.fill(0.16 * power);
    out.push({ type: 'drift', power });
  }

  /** Lay the skis over and they load up like springs. Roll off the edge and they throw you on. Returns the push, m/s. */
  private carve(dt: number, steer: number, speed: number, out: RiderEvent[]): number {
    this.sinceCarve += dt;
    if (this.sinceCarve > 1.8) this.carveChain = 0;
    if (this.drifting) return 0;
    if (this.ride === 'sledge' || this.braking || speed < 11) {
      this.charge = Math.max(0, this.charge - dt * 2);
      return 0;
    }
    const side = Math.sign(this.lean);
    const laid = Math.abs(this.lean);
    if (laid > 0.55 && (this.charge === 0 || side === this.carveSide)) {
      this.carveSide = side;
      this.charge = Math.min(1, this.charge + (dt / CARVE_TIME) * laid * (1 - this.skid * 0.9));
      return 0;
    }
    const power = this.charge;
    this.charge = 0;
    if (power < 0.35) return 0;
    this.carveChain = Math.min(6, this.carveChain + 1);
    this.sinceCarve = 0;
    this.kick = Math.max(this.kick, 0.5);
    this.fill(0.05 * power);
    out.push({ type: 'carve', power, chain: this.carveChain });
    // Straight across to the other edge is the ski's own rebound, and worth more than standing up.
    const push = 3.6 * power * (1 + this.carveChain * 0.1) * (steer * this.carveSide < -0.3 ? 1.15 : 1);
    this.pace = Math.max(this.pace, Math.min(speed + push, this.rule.top));
    return push;
  }

  /** Double-poling, in strokes: asked for with the tuck key while slow, and on its own on the flat. Returns m/s². */
  private pole(dt: number, input: RiderInput, along: number, steep: number, out: RiderEvent[]): number {
    const wants = !input.brake && ((input.tuck && along < PUSH_LIMIT) || (along < 6 && (steep < 0.13 || along < 2.2)));
    if (!wants && this.pushPhase < 0) return 0;
    const last = this.pushPhase;
    this.pushPhase = Math.max(0, this.pushPhase) + (input.tuck ? 1.5 : 1.15) * dt;
    if (last < 0.3 && this.pushPhase >= 0.3) out.push({ type: 'push' });
    const thrust = this.pushPhase > 0.3 && this.pushPhase < 0.62 ? (input.tuck ? 17 : 10) * Math.max(0.2, 1 - along / 36) : 0;
    // Always finish the stroke, then stop if it is no longer needed.
    if (this.pushPhase >= 1) this.pushPhase = wants ? 0 : -1;
    return thrust;
  }

  /** Spring off the snow. It goes on lifting for a moment while the button stays down. */
  private pop(out: RiderEvent[], power: number) {
    if (this.ride === 'sledge') power *= 0.82;
    this.vel.y += power;
    this.jumped = true;
    this.buffer = 0;
    this.hang = HANG;
    out.push({ type: 'jump', power });
  }

  /** Bumps are what knees are for. Only a lip or a real drop, one with proper air under it, lets go of you. */
  private leaves(): boolean {
    const { at, vel, field } = this;
    const gap = (t: number) => at.y + vel.y * t - 0.5 * G * t * t - field.height(at.x + vel.x * t, at.z + vel.z * t);
    return gap(0.2) > 0.2 && gap(0.42) > 0.8;
  }

  private takeOff(out: RiderEvent[], lift: number) {
    this.at.y += lift;
    this.grounded = false;
    this.airTime = this.spin = this.flip = this.grabTime = this.grabHeld = 0;
    this.spinVel = this.flipVel = 0;
    this.heldSteer = this.heldFlip = 2;
    this.grab = '';
    this.grabs = [];
    this.from.copy(this.at);
    this.look = 0;
    this.toLand = 9;
    this.pushPhase = -1;
    this.skid = this.load = 0;
    this.braking = this.tucked = this.drifting = this.jumped = false;
    this.charge = this.hang = 0;
    out.push({ type: 'air' });
  }

  private fly(dt: number, input: RiderInput, out: RiderEvent[]) {
    const { vel, at, rule, field } = this;
    const sled = this.ride === 'sledge';
    this.airTime += dt;
    // Pressed just too late for the lip: it still counts.
    if (this.buffer > 0 && !this.jumped && this.airTime < LATE) this.pop(out, POP_LIP);
    if (this.hang > 0) {
      this.hang = input.jump ? this.hang - dt : 0;
      vel.y += LIFT * dt;
    }
    vel.y -= G * (this.burning ? 0.6 : 1) * dt;
    if (this.burning) vel.addScaledVector(this.t.copy(vel).setY(0).normalize(), 8 * dt);
    vel.multiplyScalar(1 - rule.drag * 0.8 * vel.length() * dt);
    this.lean += (input.steer * 0.5 - this.lean) * (1 - Math.exp(-4 * dt));

    // A key still down from the snow steers the flight a little. Let go and press again to throw a trick with it.
    const free = (held: number, now: number) => (held === 2 ? (Math.abs(now) < 0.25 ? 0 : Math.sign(now)) : held && (Math.abs(now) < 0.25 || Math.sign(now) !== held) ? 0 : held);
    this.heldSteer = free(this.heldSteer, input.steer);
    this.heldFlip = free(this.heldFlip, input.flip);
    const spinning = this.heldSteer ? 0 : input.steer;
    const flipping = this.heldFlip ? 0 : input.flip;
    const flat = Math.hypot(vel.x, vel.z);
    if (flat > 4) {
      const going = Math.atan2(-vel.x, -vel.z);
      const shove = input.steer * (this.heldSteer ? 10 : 4) * dt;
      vel.x += Math.cos(going) * shove;
      vel.z -= Math.sin(going) * shove;
      // The skis swing round to where you are going, so you come down ready to ride.
      this.yaw += wrap(going - this.yaw) * (1 - Math.exp(-3.5 * dt));
    }

    if ((this.look -= dt) <= 0) {
      this.look = 0.08;
      this.toLand = this.predict();
    }
    const late = 1 - step01(this.toLand, 0.12, 0.42);
    const trying = this.airTime > 0.12;
    // Spin and flip: hold for more, let go and the body comes round to square by itself.
    const turnTo = (now: number, v: number, want: number, rate: number, unit: number) => {
      if (want && trying && this.toLand > 0.3 + 0.35 * rule.help) return v + (want * rate * (1 - late * 0.6) - v) * (1 - Math.exp(-7 * dt));
      const goal = Math.round((now + v * 0.16) / unit) * unit;
      const pull = clamp((goal - now) * 7.5, -rate * 1.15, rate * 1.15);
      return v + (pull - v) * (1 - Math.exp(-(5 + 5 * rule.help) * dt));
    };
    this.spinVel = turnTo(this.spin, this.spinVel, -spinning, sled ? 5 : 7.2, sled ? TAU : Math.PI);
    this.flipVel = turnTo(this.flip, this.flipVel, flipping, sled ? 5.6 : 6.8, TAU);
    this.spin += this.spinVel * dt;
    this.flip += this.flipVel * dt;

    const want = input.grab && this.airTime > 0.15 && this.toLand > 0.16;
    if (want) {
      if (!this.grab) {
        this.grab = sled ? (input.grab < 0 ? 'superman' : 'nohands') : input.grab < 0 ? (spinning ? 'safety' : 'mute') : flipping ? 'spread' : 'tail';
        this.grabHeld = 0;
      }
      this.grabHeld += dt;
      this.grabTime += dt;
      if (this.grabHeld > 0.22 && !this.grabs.includes(this.grab)) this.grabs.push(this.grab);
    } else this.grab = '';

    at.addScaledVector(vel, dt);
    const ground = field.height(at.x, at.z);
    if (at.y > ground) return;
    // Still running off the end of the ramp: that is not a landing.
    if (this.airTime < 0.14) {
      at.y = ground + 0.02;
      return;
    }
    at.y = ground;
    this.land(out);
  }

  /** Seconds until the arc meets the snow. */
  private predict(): number {
    const { at, vel } = this;
    for (let t = 0.1; t < 4; t += t < 1 ? 0.08 : 0.2) if (at.y + vel.y * t - 0.5 * G * t * t < this.field.base(at.x + vel.x * t, at.z + vel.z * t) + 0.3) return t;
    return 4;
  }

  private land(out: RiderEvent[]) {
    const { vel, at, normal: n, rule } = this;
    this.field.normal(at.x, at.z, n, 1);
    const impact = Math.max(0, -vel.dot(n));
    const sled = this.ride === 'sledge';
    // How far from square the landing is.
    this.yaw += this.spin;
    const going = Math.atan2(-vel.x, -vel.z);
    const flat = Math.hypot(vel.x, vel.z);
    let twist = flat > 3 ? wrap(going - this.yaw) : 0;
    const backwards = !sled && Math.abs(twist) > 2.1;
    if (backwards) twist = wrap(twist - Math.PI);
    const tip = Math.abs(wrap(this.flip));
    const quality = 1 - Math.max(Math.abs(twist) / 1.15, tip / 0.95, (impact / (rule.jolt * 1.15)) ** 2);
    const fell = Math.abs(twist) > 1.15 * rule.fall || tip > 0.95 * rule.fall || impact > rule.jolt;
    if (fell && this.airTime > 0.25) {
      this.dead = true;
      out.push({ type: 'crash', why: 'landing' });
      return;
    }
    if (backwards) this.yaw += Math.PI;
    this.yaw += twist * 0.5;
    this.grounded = true;
    vel.addScaledVector(n, impact);
    const keep = 1 - clamp((impact - 9) * 0.012, 0, 0.2) - Math.min(0.45, Math.abs(twist) * 0.24);
    vel.multiplyScalar(keep);
    // Whatever speed the drop gave you is yours to use.
    this.pace = Math.max(this.pace, Math.min(vel.length(), rule.top));
    this.snowTime = 0;
    this.dipVel = -Math.min(7.5, 1.4 + impact * 0.5);
    this.jolt = sled ? Math.min(1, impact / 9) : 0;
    const length = Math.hypot(at.x - this.from.x, at.z - this.from.z);
    out.push({ type: 'land', impact, air: this.airTime, spin: this.spin, flip: this.flip, grab: this.grabTime, grabs: this.grabs, quality: clamp(quality, 0, 1), switch: backwards, drop: this.from.y - at.y, length });
    this.spin = this.flip = this.spinVel = this.flipVel = this.airTime = 0;
    this.grab = '';
  }

  private hit(out: RiderEvent[]) {
    const { at, vel, rule } = this;
    const list = this.solids.near(at.x, at.z);
    if (!list) return;
    for (const s of list) {
      if (s.off) continue;
      const dx = at.x - s.x;
      const dz = at.z - s.z;
      const d = Math.hypot(dx, dz);
      const r = s.r + (this.ride === 'sledge' ? 0.55 : 0.38);
      if (at.y > s.y + s.tall) continue;
      if (d < r) {
        const ux = dx / (d || 1);
        const uz = dz / (d || 1);
        const into = -(vel.x * ux + vel.z * uz);
        at.x = s.x + ux * r;
        at.z = s.z + uz * r;
        if (into <= 0) continue;
        if (into > (s.kind === 'tree' ? 11 : 12) * rule.crash) {
          this.dead = true;
          out.push({ type: 'crash', why: s.kind === 'wall' ? 'wall' : s.kind });
          return;
        }
        // A glancing blow shoves you off it.
        vel.x += ux * into * 1.35;
        vel.z += uz * into * 1.35;
        vel.multiplyScalar(0.86);
        out.push({ type: 'bump', hard: into / 8 });
      } else if (d < r + 1.5 && vel.lengthSq() > 170 && this.clock - (this.passed.get(s) ?? -9) > 3) {
        this.passed.set(s, this.clock);
        out.push({ type: 'close', side: Math.sign(-dx * Math.cos(this.yaw) + dz * Math.sin(this.yaw)) || 1, metres: d - r });
      }
    }
    if (this.passed.size > 60) this.passed.clear();
  }
}
