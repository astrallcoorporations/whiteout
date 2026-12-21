import * as THREE from 'three';

/**
 * Hand-made moments laid over the procedural rider pose.
 *
 * `Skier.pose` works out where the body wants to be from the physics. This adds the acting on top: the pop off
 * a lip, the stomp or the stumble on the way down, getting up after a crash, the whiplash of a boost, waiting on
 * the start line, the celebration at the finish, and how each rival carries themselves.
 *
 * Nothing here moves a joint directly. Every clip writes into a `Nudge`, a handful of numbers the pose already
 * understands (how low, how bent, where the hands go), so the IK keeps every bone its proper length and every
 * moment blends with whatever the rider is already doing. A few sines per rider per frame: cheap.
 *
 * Rider-local space: faces -Z, +X is their right, Y up. Hand targets are relative to the chest joint and written
 * for the right hand; the left one is mirrored unless a clip says otherwise.
 */

export type Moment =
  /** Springing off a lip or an ollie: a quick compress, then everything extends. */
  | 'pop'
  /** An ordinary touchdown: knees soak it up, hands go forward. */
  | 'land'
  /** A clean trick landing: absorb, then a fist pump. */
  | 'stomp'
  /** A sloppy landing: windmilling arms, a ski skidding out, pitching about to stay up. */
  | 'sloppy'
  /** Back on their feet after a crash: on a knee, hands on the snow, push up, shake it off. */
  | 'rise'
  /** A boost or drift release: thrown back by it, then folding forward into a tuck. */
  | 'boost'
  /** The mid-air rocket: stretched straight, arms flung back, head back. */
  | 'rocket';

/** Who is riding, for the way they move. The player has no style. */
export type RiderStyle = 'moose' | 'yuki' | 'bjorn' | null;

const DURATION: Record<Moment, number> = {
  pop: 0.36,
  land: 0.42,
  stomp: 0.75,
  sloppy: 1.1,
  rise: 1.35,
  boost: 0.6,
  rocket: 0.9,
};

/** Seconds to fade in and out. A landing hits at once; getting up starts already down. */
const ATTACK: Record<Moment, number> = { pop: 0.03, land: 0.02, stomp: 0.02, sloppy: 0.03, rise: 0, boost: 0.03, rocket: 0.04 };
const RELEASE: Record<Moment, number> = { pop: 0.1, land: 0.2, stomp: 0.2, sloppy: 0.3, rise: 0.35, boost: 0.2, rocket: 0.3 };

/** What this frame wants changed. Everything is added to, or blended into, the procedural pose. */
export class Nudge {
  crouch = 0; // added to the knee bend, 0..1 scale
  bend = 0; // added to the forward bend of the spine (radians)
  tilt = 0; // added to the sideways lean of the spine (radians)
  twist = 0; // shoulders turned, + brings the right shoulder forward
  hip = new THREE.Vector3(); // added to the hip joint
  look = new THREE.Vector3(); // added to the head's direction before it is normalised
  /** Hand targets (chest-relative, summed with weights), their total weight, and a plain offset on top. */
  hand = [new THREE.Vector3(), new THREE.Vector3()];
  handW = [0, 0];
  handAdd = [new THREE.Vector3(), new THREE.Vector3()];
  ski = [new THREE.Vector3(), new THREE.Vector3()]; // added to each ski's position
  skiRot = [new THREE.Vector3(), new THREE.Vector3()]; // added to each ski's x/y/z rotation
  /** 0..1: the pole held up in the air instead of trailing; `twirl` spins it round the hand. */
  poleUp = [0, 0];
  twirl = 0;
  /** How much of the braking pose to keep. Bjorn does not brake. */
  brake = 1;

  clear() {
    this.crouch = this.bend = this.tilt = this.twist = this.twirl = 0;
    this.brake = 1;
    this.hip.set(0, 0, 0);
    this.look.set(0, 0, 0);
    for (let i = 0; i < 2; i++) {
      this.hand[i]!.set(0, 0, 0);
      this.handW[i] = 0;
      this.handAdd[i]!.set(0, 0, 0);
      this.ski[i]!.set(0, 0, 0);
      this.skiRot[i]!.set(0, 0, 0);
      this.poleUp[i] = 0;
    }
  }

  /** Pull hand `i` (0 left, 1 right) toward `x, y, z` from the chest, by `w`. */
  reach(i: number, x: number, y: number, z: number, w: number) {
    if (w <= 0) return;
    this.hand[i]!.x += x * w;
    this.hand[i]!.y += y * w;
    this.hand[i]!.z += z * w;
    this.handW[i] = this.handW[i]! + w;
  }

  /** Both hands toward a right-hand target, the left one mirrored. */
  both(x: number, y: number, z: number, w: number) {
    this.reach(1, x, y, z, w);
    this.reach(0, -x, y, z, w);
  }

  /** Pull a hand already placed by the pose (rider-local) toward this frame's target, `scale` of the way. */
  blendHand(i: number, chest: THREE.Vector3, hand: THREE.Vector3, scale = 1) {
    const w = this.handW[i]!;
    if (w > 1e-3) hand.lerp(tmp.copy(this.hand[i]!).divideScalar(w).add(chest), Math.min(1, w) * scale);
    hand.addScaledVector(this.handAdd[i]!, scale);
  }

  /** Where a pole tip goes when it is held up (or twirled) instead of trailing. */
  raisePole(i: number, hand: THREE.Vector3, tip: THREE.Vector3, time: number) {
    const up = this.poleUp[i]!;
    if (up <= 0) return;
    const s = i ? 1 : -1;
    const a = time * 9 + i * Math.PI;
    tmp.set(s * 0.3, 1, 0.15).lerp(tmp2.set(s * 0.2 + Math.cos(a) * 0.75, 0.35 + Math.sin(a) * 0.75, 0.1), this.twirl);
    tip.lerp(tmp.add(hand), up);
  }
}

/** What the rider is doing, as far as the acting needs to know. */
export interface AnimInput {
  time: number;
  speed: number;
  /** Off the ground this frame. */
  airborne: boolean;
  /** 0..1, eased. */
  air: number;
  sled: boolean;
  lean: number;
  /** The trick's turn so far, in radians. */
  spin: number;
  flip: number;
  roll: number;
  /** Stood still, waiting. */
  idle: boolean;
  /** Over the line: the medal won, 0 none, 1 bronze, 2 silver, 3 gold, 4 Hex. Below 0 still racing. */
  cheer: number;
  /** Seen through your own eyes: keep the head steady. */
  fp: boolean;
}

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** 0 before `a`, up to 1 at `peak`, back to 0 at `b`. */
const bump = (u: number, a: number, peak: number, b: number) => (u <= a || u >= b ? 0 : u < peak ? smooth((u - a) / (peak - a)) : 1 - smooth((u - peak) / (b - peak)));

interface Playing {
  name: Moment;
  t: number;
  power: number;
}

export class RiderAnim {
  style: RiderStyle = null;
  readonly nudge = new Nudge();
  private playing: Playing[] = [];
  private idleW = 0;
  private cheerW = 0;
  private tier = 0;
  private wasAir = false;
  private airTime = 0;
  private sinceLand = 9;
  private sincePop = 9;
  private last = { spin: 0, flip: 0, roll: 0 };
  private wrap = 0;
  private curl = 0;

  /** Start a moment. Playing it again restarts it, a bigger one wins. */
  play(name: Moment, power = 1) {
    const on = this.playing.find((p) => p.name === name);
    if (on) {
      on.t = 0;
      on.power = Math.max(on.power, power);
    } else this.playing.push({ name, t: 0, power });
    if (name === 'land' || name === 'stomp' || name === 'sloppy') {
      this.sinceLand = 0;
      // Only one way of landing at a time.
      this.playing = this.playing.filter((p) => p.name === name || (p.name !== 'land' && p.name !== 'stomp' && p.name !== 'sloppy'));
    }
    if (name === 'pop') this.sincePop = 0;
  }

  /** Back to standing, as at the start of a run. */
  reset() {
    this.playing.length = 0;
    this.idleW = this.cheerW = this.wrap = this.curl = 0;
    this.wasAir = false;
    this.airTime = 0;
    this.sinceLand = this.sincePop = 9;
    this.last = { spin: 0, flip: 0, roll: 0 };
  }

  /** Work out this frame's nudge. */
  update(dt: number, p: AnimInput): Nudge {
    const n = this.nudge;
    n.clear();
    this.sinceLand += dt;
    this.sincePop += dt;

    // Takeoff and touchdown play themselves, for everyone. The game can ask for a better landing first.
    if (p.airborne && !this.wasAir) {
      this.airTime = 0;
      if (this.sincePop > 0.6) this.play('pop', p.speed > 8 ? 1 : 0.6);
    }
    if (p.airborne) this.airTime += dt;
    if (!p.airborne && this.wasAir && this.airTime > 0.22 && this.sinceLand > 0.15) this.touchdown();
    this.wasAir = p.airborne;

    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    this.idleW += ((p.idle && p.cheer < 0 ? 1 : 0) - this.idleW) * k(3);
    this.cheerW += ((p.cheer >= 0 ? 1 : 0) - this.cheerW) * k(5);
    if (p.cheer >= 0) this.tier = p.cheer;

    this.riding(p, n);
    this.tricks(dt, p, n);
    if (this.idleW > 0.01) this.waiting(p, n, this.idleW);
    if (this.cheerW > 0.01) this.celebrate(p, n, this.cheerW);

    for (const m of this.playing) {
      m.t += dt;
      const dur = DURATION[m.name];
      const u = m.t / dur;
      const w = Math.min(ATTACK[m.name] > 0 ? m.t / ATTACK[m.name] : 1, (dur - m.t) / RELEASE[m.name], 1) * m.power;
      if (w > 0) CLIPS[m.name](n, clamp01(u), w, p);
    }
    this.playing = this.playing.filter((m) => m.t < DURATION[m.name]);

    // Through your own eyes the camera rides the head: keep the acting out of the view.
    if (p.fp) {
      n.crouch *= 0.25;
      n.bend *= 0.25;
      n.tilt *= 0.25;
      n.hip.multiplyScalar(0.25);
      n.look.multiplyScalar(0.15);
    }
    return n;
  }

  /** Landed without being told how: each rider lands their own way. */
  private touchdown() {
    const big = Math.min(1, 0.45 + this.airTime / 1.4);
    if (this.style === 'moose' && Math.random() < 0.4) this.play('sloppy', 0.8);
    else if (this.style === 'yuki') this.play('stomp', 0.45);
    else this.play('land', big);
  }

  /** How each rival carries themselves on the way down. */
  private riding(p: AnimInput, n: Nudge) {
    const t = p.time;
    const go = clamp01(p.speed / 25) * (1 - this.idleW) * (1 - this.cheerW);
    if (go <= 0) return;
    if (this.style === 'moose') {
      // All elbows. Arms flap for balance, harder in the air; the head bobs; the legs bicycle over jumps.
      const flap = (0.5 + p.air) * go;
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        n.handAdd[i]!.set(Math.sin(t * 7 + i) * 0.07 * s * flap, Math.sin(t * 8.3 + i * 2) * 0.13 * flap, Math.cos(t * 7.4 + i) * 0.1 * flap);
        n.ski[i]!.z += Math.sin(t * 13 + i * Math.PI) * 0.22 * p.air;
        n.ski[i]!.y += Math.max(0, Math.cos(t * 13 + i * Math.PI)) * 0.14 * p.air;
      }
      n.look.x += Math.sin(t * 5.1) * 0.12 * go;
      n.tilt += -p.lean * 0.12 * go;
      n.crouch += Math.sin(t * 6.3) * 0.03 * go;
    } else if (this.style === 'yuki') {
      // Quiet. Tall, hands in close, chin up, nothing wasted.
      n.crouch -= 0.05 * go;
      n.look.y += 0.12 * go;
      for (let i = 0; i < 2; i++) n.handAdd[i]!.set((i ? -1 : 1) * 0.11 * go, 0.04 * go, -0.04 * go);
    } else if (this.style === 'bjorn') {
      // Flat on his back, arms in the air, yelling all the way down. No brakes.
      const fast = clamp01((p.speed - 14) / 14) * go;
      n.brake = 0;
      n.bend -= 0.35 * go;
      n.look.y += 0.32 * fast;
      n.look.z += 0.22 * fast;
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        n.reach(i, s * 0.36, 0.56 + Math.sin(t * 11 + i) * 0.1, -0.05 + Math.cos(t * 9 + i * 1.3) * 0.12, 0.85 * fast);
      }
    }
  }

  /** In the air: the head leads a spin, the chin tucks into a flip. */
  private tricks(dt: number, p: AnimInput, n: Nudge) {
    // A new trick starts its turn again from nothing: that jump is not a spin.
    const rate = (now: number, was: number) => (dt > 0 && Math.abs(now - was) < 3 ? (now - was) / dt : 0);
    const spinRate = p.airborne ? rate(p.spin, this.last.spin) : 0;
    const flipRate = p.airborne ? rate(p.flip + p.roll, this.last.flip + this.last.roll) : 0;
    this.last = { spin: p.spin, flip: p.flip, roll: p.roll };
    const ease = 1 - Math.exp(-10 * dt);
    this.wrap += (THREE.MathUtils.clamp(spinRate / 14, -1, 1) - this.wrap) * ease;
    this.curl += (clamp01(Math.abs(flipRate) / 9) - this.curl) * ease;
    if (Math.abs(this.wrap) > 0.01) {
      // Positive spin turns them to their left: look over that shoulder and sweep both arms into it.
      n.look.x -= this.wrap * 0.55;
      n.twist -= this.wrap * 0.16;
      for (let i = 0; i < 2; i++) n.handAdd[i]!.x -= this.wrap * 0.2;
    }
    if (this.curl > 0.01) {
      n.look.y -= this.curl * 0.45;
      n.look.z -= this.curl * 0.3;
      n.crouch += this.curl * 0.12;
    }
  }

  /** On the start line, waiting for the off. */
  private waiting(p: AnimInput, n: Nudge, w: number) {
    const t = p.time;
    if (this.style === 'moose') {
      // Can't keep still: bouncing on the skis, rolling the shoulders, swinging the arms round.
      n.crouch += (0.1 + Math.sin(t * 4.4) * 0.1) * w;
      n.hip.x += Math.sin(t * 1.3) * 0.08 * w;
      const a = t * 2.6;
      n.reach(1, 0.5, 0.1 + Math.sin(a) * 0.35, -0.1 + Math.cos(a) * 0.3, 0.9 * w);
      n.reach(0, -0.5, 0.1 + Math.sin(a + Math.PI) * 0.35, -0.1 + Math.cos(a + Math.PI) * 0.3, 0.9 * w);
      n.look.x += Math.sin(t * 0.9) * 0.3 * w;
      return;
    }
    if (this.style === 'yuki') {
      // Arms folded, weight on one hip, looking off down the hill like she's already won.
      n.hip.x += 0.05 * w;
      n.tilt += 0.05 * w;
      n.reach(1, -0.11, -0.17, -0.23, w);
      n.reach(0, 0.12, -0.2, -0.21, w);
      n.look.x += 0.18 * w;
      n.look.y += 0.1 * w;
      n.crouch -= 0.06 * w;
      return;
    }
    if (this.style === 'bjorn' || p.sled) {
      // Rocking the sledge forward and back, drumming the rails.
      n.bend += Math.sin(t * (this.style === 'bjorn' ? 5 : 2.2)) * (this.style === 'bjorn' ? 0.22 : 0.08) * w;
      if (this.style === 'bjorn') for (let i = 0; i < 2; i++) n.reach(i, (i ? 1 : -1) * 0.22, -0.32 + Math.abs(Math.sin(t * 9 + i * 1.6)) * 0.16, -0.28, w);
      n.look.x += Math.sin(t * 0.5) * 0.25 * w;
      return;
    }
    // Everyone else: shifting weight, a little knee bounce, glancing about, tapping a pole now and then.
    n.hip.x += Math.sin(t * 1.1) * 0.04 * w;
    n.crouch += (0.05 + Math.sin(t * 2.2) * 0.04) * w;
    n.look.x += Math.sin(t * 0.45) * 0.35 * w;
    n.both(0.34, -0.34, -0.22, 0.4 * w);
    const tap = Math.pow(Math.max(0, Math.sin(t * 1.9)), 10);
    n.reach(1, 0.36, -0.05, -0.48, tap * 0.8 * w);
  }

  /** Over the line. The better the medal, the bigger the show. */
  private celebrate(p: AnimInput, n: Nudge, w: number) {
    const t = p.time;
    const tier = this.tier;
    if (this.style === 'bjorn') {
      // Whatever happened: head back, both arms up, shaking them at the sky.
      n.bend -= 0.3 * w;
      n.look.y += 0.4 * w;
      n.look.z += 0.25 * w;
      for (let i = 0; i < 2; i++) n.reach(i, (i ? 1 : -1) * 0.4, 0.62 + Math.sin(t * 28 + i) * 0.06, Math.cos(t * 25 + i) * 0.05, w);
      return;
    }
    if (this.style === 'yuki') {
      // One hand up, cool as anything. Both for the very best.
      n.crouch -= 0.05 * w;
      n.look.y += 0.15 * w;
      if (tier >= 1) n.reach(1, 0.26, 0.48, -0.04, w);
      if (tier >= 4) n.reach(0, -0.26, 0.48, -0.04, w);
      if (tier >= 3) n.poleUp[1] = w;
      return;
    }
    const loud = this.style === 'moose' ? 1.6 : 1;
    if (tier <= 0) {
      // Made it. Hands on the knees, getting the breath back.
      n.bend += 0.35 * w;
      n.crouch += 0.18 * w;
      n.hip.y += Math.sin(t * 3) * 0.015 * w;
      n.both(0.17, -0.5, -0.3, w);
      return;
    }
    if (tier === 1) {
      // Bronze: one fist pumping.
      n.reach(1, 0.3, 0.18 + 0.26 * Math.max(0, Math.sin(t * 6)), -0.14, w);
      n.reach(0, -0.42, -0.25, -0.18, 0.6 * w);
      n.crouch += Math.max(0, Math.sin(t * 6)) * 0.05 * loud * w;
    } else if (tier === 2) {
      // Silver: both arms up in a V, bouncing.
      n.both(0.46, 0.55, -0.05, w);
      n.crouch += Math.abs(Math.sin(t * 5)) * 0.08 * loud * w;
      n.look.y += 0.15 * w;
    } else if (tier === 3) {
      // Gold: poles raised over the head, bouncing, looking up.
      n.both(0.3, 0.64, -0.04, w);
      n.poleUp[0] = n.poleUp[1] = w;
      n.crouch += Math.abs(Math.sin(t * 5)) * 0.12 * loud * w;
      n.look.y += 0.3 * w;
    } else {
      // Hex: the whole show. Jumping, arms pumping in turn, a pole twirling, head thrown back.
      const hop = Math.max(0, Math.sin(t * 6));
      n.hip.y += 0.16 * hop * w;
      for (let i = 0; i < 2; i++) n.ski[i]!.y += 0.22 * hop * w;
      n.reach(1, 0.36, 0.34 + 0.36 * Math.sin(t * 6), -0.05, w);
      n.reach(0, -0.36, 0.34 + 0.36 * Math.sin(t * 6 + Math.PI), -0.05, w);
      n.poleUp[0] = n.poleUp[1] = w;
      n.twirl = w;
      n.look.y += 0.42 * w;
      n.look.z += 0.15 * w;
      n.tilt += Math.sin(t * 3) * 0.14 * w;
      n.crouch -= 0.08 * w;
    }
    if (this.style === 'moose') {
      for (let i = 0; i < 2; i++) n.handAdd[i]!.set(Math.sin(t * 9 + i) * 0.1 * w, Math.cos(t * 8 + i * 2) * 0.1 * w, 0);
    }
  }
}

type Clip = (n: Nudge, u: number, w: number, p: AnimInput) => void;

const CLIPS: Record<Moment, Clip> = {
  pop(n, u, w) {
    // Down for the first third, then the legs fire and the arms swing up and through.
    n.crouch += (0.4 * bump(u, 0, 0.18, 0.34) - 0.34 * bump(u, 0.28, 0.5, 1)) * w;
    n.bend += 0.25 * bump(u, 0, 0.18, 0.4) * w;
    const swing = smooth(u / 0.6);
    n.both(0.3 + swing * 0.1, -0.36 + swing * 0.42, 0.22 - swing * 0.55, 0.7 * w);
  },

  land(n, u, w) {
    const soak = Math.pow(1 - u, 2);
    n.crouch += 0.48 * soak * w;
    n.bend += 0.28 * soak * w;
    n.both(0.44, -0.16, -0.42, 0.5 * soak * w);
  },

  stomp(n, u, w) {
    const soak = Math.pow(1 - smooth(u / 0.5), 2);
    n.crouch += 0.42 * soak * w;
    n.bend += 0.22 * soak * w;
    // Arms out wide on the stomp, then the right fist comes up.
    n.both(0.55, -0.08, -0.12, bump(u, 0, 0.12, 0.5) * w);
    const pump = bump(u, 0.3, 0.55, 1);
    n.reach(1, 0.24, 0.46, -0.1, pump * w);
    n.reach(0, -0.48, -0.2, -0.15, pump * 0.6 * w);
    n.look.y += 0.15 * pump * w;
  },

  sloppy(n, u, w) {
    const left = 1 - u;
    n.crouch += (0.5 * left + Math.sin(u * Math.PI * 6) * 0.1 * left) * w;
    // Pitching forward and back, falling to one side and catching it.
    n.bend += Math.sin(u * Math.PI * 5) * 0.38 * left * w;
    n.tilt += Math.sin(u * Math.PI * 3.3) * 0.32 * left * w;
    n.look.x += Math.sin(u * Math.PI * 4) * 0.3 * left * w;
    // Both arms windmilling, half a turn apart.
    for (let i = 0; i < 2; i++) {
      const a = u * Math.PI * 6 + i * Math.PI;
      n.reach(i, (i ? 1 : -1) * 0.48, 0.12 + Math.sin(a) * 0.36, -0.08 + Math.cos(a) * 0.36, 0.95 * w);
    }
    // One ski skids out sideways and gets dragged back in.
    const skid = bump(u, 0, 0.22, 0.8);
    n.ski[1]!.x += 0.26 * skid * w;
    n.skiRot[1]!.y -= 0.45 * skid * w;
    n.skiRot[1]!.z += 0.3 * skid * w;
  },

  rise(n, u, w, p) {
    // Down on one knee, folded over, hand pushing on the snow...
    const down = 1 - smooth(u / 0.7);
    n.crouch += 0.95 * down * w;
    n.bend += 0.95 * (1 - smooth(u / 0.75)) * w;
    if (!p.sled) {
      n.ski[0]!.z += 0.18 * down * w;
      n.ski[1]!.z -= 0.1 * down * w;
    }
    const kneel = 1 - smooth(u / 0.4);
    n.reach(1, 0.32, -0.8, -0.32, kneel * w);
    n.reach(0, -0.2, -0.46, -0.3, kneel * w);
    // ...hands on the knees to stand...
    n.both(0.2, -0.44, -0.3, bump(u, 0.3, 0.55, 0.85) * w);
    // ...and a shake of the head to clear it.
    n.look.x += Math.sin(u * 42) * 0.18 * bump(u, 0.72, 0.84, 1) * w;
  },

  boost(n, u, w) {
    // Snapped back by it...
    const back = bump(u, 0, 0.14, 0.55);
    n.bend -= 0.55 * back * w;
    n.look.y += 0.25 * back * w;
    n.look.z += 0.35 * back * w;
    n.both(0.4, -0.22, 0.45, 0.8 * back * w);
    // ...then down into it.
    const dig = bump(u, 0.38, 0.68, 1);
    n.crouch += 0.3 * dig * w;
    n.bend += 0.4 * dig * w;
    n.both(0.12, -0.12, -0.36, 0.7 * dig * w);
  },

  rocket(n, u, w) {
    const kick = bump(u, 0, 0.12, 1);
    n.crouch -= 0.4 * kick * w;
    n.bend -= 0.3 * bump(u, 0, 0.12, 0.6) * w;
    n.bend += 0.3 * bump(u, 0.45, 0.75, 1) * w;
    n.look.y += 0.3 * kick * w;
    n.look.z += 0.3 * bump(u, 0, 0.12, 0.6) * w;
    // Arms flung back past the hips, legs together, ski tips up.
    n.both(0.26, -0.5, 0.42, 0.9 * kick * w);
    for (let i = 0; i < 2; i++) {
      n.ski[i]!.x -= (i ? 1 : -1) * 0.06 * kick * w;
      n.skiRot[i]!.x += 0.25 * kick * w;
    }
  },
};
