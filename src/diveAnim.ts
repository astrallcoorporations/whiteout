import * as THREE from 'three';

/**
 * Hand-keyed rider animations for the dive moves: the head-first nosedive, the pull-up save, the 400 km/h aero tuck,
 * the skis-together ram through ice, the dive under lake ice and the spring back out, the boost-up jump, and on a
 * sledge the throw, the leap and the catch.
 *
 * Each move is a few key poses on a simple body (hip height, spine angle, where the hands and feet go, whether the
 * skis are on the feet or held out front), eased between over time and laid over whatever the rider rig already
 * posed, by a weight. Limbs are re-solved with two-bone IK afterwards. Nothing here knows about physics: the rig
 * passes in times and weights, so the same keyframer can drive any other move. `Body`, `keys` and `DiveAnimator.lay`
 * are the reusable parts.
 */

export type RigJoint =
  | 'hip'
  | 'chest'
  | 'head'
  | 'shL'
  | 'shR'
  | 'elL'
  | 'elR'
  | 'haL'
  | 'haR'
  | 'hpL'
  | 'hpR'
  | 'knL'
  | 'knR'
  | 'anL'
  | 'anR';

/** What the rider rig hands over: its joints and gear in rider space (facing -Z, +X their right), and its bone lengths. */
export interface DiveRig {
  j: Record<RigJoint, THREE.Vector3>;
  skis: THREE.Object3D[];
  /** Pole tips, which follow the hands. */
  tips: THREE.Vector3[];
  /** Which way the head faces, unit length. */
  look: THREE.Vector3;
  /** The sledge (or sleigh) under a seated rider, or null on skis. */
  hull: THREE.Object3D | null;
  sledding: boolean;
  bones: {
    upper: number;
    fore: number;
    thigh: number;
    shin: number;
    spine: number;
    legDrop: number;
  };
  time: number;
}

/** Where each dive move is up to. Times are seconds since the moment, -1 when it is not happening. */
export interface DiveMoves {
  /** 0..1 head-first in the air. */
  nose: number;
  /** Pulling out of a nosedive, before the snow arrives. */
  pulling: boolean;
  /** Since the saved nosedive hit the snow. */
  saved: number;
  /** 0..1 of the fling still on: the low aero tuck. */
  fling: number;
  /** 0..1 skis shoved out in front together. */
  ram: number;
  /** 0..1 through the dive under lake ice. */
  under: number;
  /** Since bursting back up out of the ice. */
  out: number;
  /** Since the boost-up jump. */
  boost: number;
  /** Since the sledge was thrown. */
  thrown: number;
}

export const NO_DIVE: DiveMoves = {
  nose: 0,
  pulling: false,
  saved: -1,
  fling: 0,
  ram: 0,
  under: -1,
  out: -1,
  boost: -1,
  thrown: -1,
};

/** A standing body, in rider space. Angles in radians, lengths in metres. */
export interface Body {
  hipY: number;
  hipZ: number;
  /** Spine forward from upright. */
  back: number;
  /** Hands: forward of the chest, above it, out to the side. */
  handFwd: number;
  handUp: number;
  handOut: number;
  /** Skis on the feet (0) or held together out front in the hands (1). */
  held: number;
  /** Ski tips up (+) or down (-). */
  skiPitch: number;
  /** Feet: height off the snow, behind (+) or ahead (-) of the hip, out to the side. */
  footY: number;
  footZ: number;
  footOut: number;
}

const BODY_KEYS = [
  'hipY',
  'hipZ',
  'back',
  'handFwd',
  'handUp',
  'handOut',
  'held',
  'skiPitch',
  'footY',
  'footZ',
  'footOut',
] as const;

export function mixBody(a: Body, b: Body, t: number): Body {
  const out = { ...a };
  for (const k of BODY_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Ease through a list of [time, pose] keys. Before the first key it holds the first, after the last the last. */
export function keys(list: [number, Body][], t: number): Body {
  if (t <= list[0]![0]) return list[0]![1];
  for (let i = 1; i < list.length; i++) {
    const [t1, b1] = list[i]!;
    if (t <= t1) {
      const [t0, b0] = list[i - 1]!;
      return mixBody(b0, b1, smooth((t - t0) / Math.max(1e-4, t1 - t0)));
    }
  }
  return list[list.length - 1]![1];
}

/** 1 until `hold`, easing to 0 by `end`. */
const fade = (t: number, hold: number, end: number) =>
  t < 0 ? 0 : t <= hold ? 1 : t >= end ? 0 : 1 - smooth((t - hold) / (end - hold));

const STAND: Body = {
  hipY: 1,
  hipZ: 0.05,
  back: 0.35,
  handFwd: 0.26,
  handUp: -0.3,
  handOut: 0.37,
  held: 0,
  skiPitch: 0,
  footY: 0,
  footZ: 0,
  footOut: 0.115,
};
const at = (b: Partial<Body>): Body => ({ ...STAND, ...b });

// --- The key poses -------------------------------------------------------------------------------------------------

/** Head-first: long and straight down the body, arms reaching past the head at the snow, skis trailing. */
const NOSE = at({
  hipY: 1.05,
  back: 0.05,
  handFwd: 0.12,
  handUp: 0.56,
  handOut: 0.24,
  skiPitch: 0.25,
  footZ: 0.16,
  footOut: 0.09,
});
/** The pull-up: knees yanked to the chest, arms flung back for balance, tips up to meet the snow. */
const PULL = at({
  hipY: 0.56,
  hipZ: 0.12,
  back: 0.55,
  handFwd: -0.18,
  handUp: 0.16,
  handOut: 0.6,
  skiPitch: 0.4,
  footY: 0.36,
  footZ: -0.12,
});
/** Meeting the snow: folded right down over the boots. */
const STOMP = at({
  hipY: 0.47,
  hipZ: 0.2,
  back: 1.05,
  handFwd: 0.42,
  handUp: -0.26,
  handOut: 0.46,
});
/** Downhill racer's egg: chest on the knees, fists under the chin. */
const AERO = at({
  hipY: 0.6,
  hipZ: 0.18,
  back: 1.22,
  handFwd: 0.42,
  handUp: -0.13,
  handOut: 0.1,
  footOut: 0.1,
});
/** Skis off and held together like a spear out front, tips down at the ice, legs tucked up behind. */
const RAM = at({
  hipY: 0.78,
  hipZ: 0.1,
  back: 0.95,
  handFwd: 0.62,
  handUp: -0.1,
  handOut: 0.12,
  held: 1,
  skiPitch: -0.32,
  footY: 0.28,
  footZ: 0.36,
  footOut: 0.14,
});
/** Streamlined under the ice: arms and skis stretched out past the head. */
const STREAM = at({
  hipY: 1.02,
  back: 0,
  handFwd: 0.32,
  handUp: 0.62,
  handOut: 0.08,
  held: 1,
  skiPitch: 1.25,
  footZ: 0.22,
  footOut: 0.06,
});
/** Coiled to come back up: knees in, skis pulled to the chest. */
const COIL = at({
  hipY: 0.55,
  hipZ: 0.12,
  back: 0.9,
  handFwd: 0.3,
  handUp: -0.04,
  handOut: 0.15,
  held: 1,
  skiPitch: 0.2,
  footY: 0.32,
});
/** Bursting out: everything straight and up, skis swinging back down to the feet. */
const BURST = at({
  hipY: 1.12,
  back: 0.08,
  handFwd: 0.1,
  handUp: 0.5,
  handOut: 0.36,
  held: 0.6,
  skiPitch: 0.3,
});
/** Back on the skis in the air, ready to land. */
const READY = at({ hipY: 0.82, hipZ: 0.1, back: 0.5, handFwd: 0.24, handUp: -0.05, handOut: 0.5 });
/** The boost-up: full stretch, arms to the sky. */
const STAR = at({ hipY: 1.15, back: 0.04, handFwd: 0.04, handUp: 0.64, handOut: 0.52 });
/** Then knees up into a tuck. */
const TUCK = at({
  hipY: 0.62,
  hipZ: 0.12,
  back: 0.75,
  handFwd: 0.3,
  handUp: -0.08,
  handOut: 0.22,
  skiPitch: 0.25,
  footY: 0.46,
  footZ: -0.05,
});

const PULL_KEYS: [number, Body][] = [
  [0, PULL],
  [0.12, STOMP],
  [0.36, AERO],
];
const UNDER_KEYS: [number, Body][] = [
  [0, RAM],
  [0.2, STREAM],
  [0.5, STREAM],
  [0.78, COIL],
  [1, BURST],
];
const OUT_KEYS: [number, Body][] = [
  [0, BURST],
  [0.3, READY],
];
const BOOST_KEYS: [number, Body][] = [
  [0, STAR],
  [0.2, STAR],
  [0.42, TUCK],
];

const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tC = new THREE.Vector3();
const tD = new THREE.Vector3();
const tE = new THREE.Vector3();
const qA = new THREE.Quaternion();
const eA = new THREE.Euler(0, 0, 0, 'YXZ');

/** Two-bone IK: root to target, bending toward `bend`. Writes the middle and end joints. */
export function reach(
  root: THREE.Vector3,
  target: THREE.Vector3,
  l1: number,
  l2: number,
  bend: THREE.Vector3,
  mid: THREE.Vector3,
  end: THREE.Vector3,
) {
  const dir = tE.copy(target).sub(root);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.004);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  bend.addScaledVector(dir, -bend.dot(dir)).normalize();
  mid.copy(root).addScaledVector(dir, along).addScaledVector(bend, out);
  end.copy(root).addScaledVector(dir, d);
}

export class DiveAnimator {
  /** Smoothed weights, so nothing snaps. */
  private w = { nose: 0, ram: 0, fling: 0, pull: 0 };

  /** Lay the dive moves over the pose the rig already has. Call after the rig poses itself, before skinning. */
  apply(rig: DiveRig, m: DiveMoves, dt: number) {
    const ease = (from: number, to: number, rate: number) =>
      from + (to - from) * (1 - Math.exp(-rate * dt));
    const w = this.w;
    if (rig.sledding) {
      w.nose = w.ram = w.fling = w.pull = 0;
      if (m.thrown >= 0) this.sledThrow(rig, m.thrown);
      return;
    }
    w.nose = ease(w.nose, m.nose, 7);
    w.ram = ease(w.ram, m.ram, 16);
    w.fling = ease(w.fling, m.fling, 5);
    w.pull = ease(w.pull, m.pulling ? 1 : 0, 22);

    if (w.fling > 0.01) this.lay(rig, AERO, w.fling * 0.9);
    if (w.nose > 0.01) {
      // A little flail in the arms: nobody holds a nosedive still.
      const f = Math.sin(rig.time * 11) * 0.05;
      this.lay(rig, { ...NOSE, handOut: NOSE.handOut + f, handUp: NOSE.handUp - f }, w.nose);
    }
    if (w.pull > 0.01) this.lay(rig, PULL, w.pull);
    if (m.saved >= 0) this.lay(rig, keys(PULL_KEYS, m.saved), fade(m.saved, 0.42, 0.8));
    if (w.ram > 0.01) this.lay(rig, RAM, w.ram);
    if (m.under >= 0) this.lay(rig, keys(UNDER_KEYS, m.under), 1);
    if (m.out >= 0) this.lay(rig, keys(OUT_KEYS, m.out), fade(m.out, 0.3, 0.55));
    if (m.boost >= 0) this.lay(rig, keys(BOOST_KEYS, m.boost), fade(m.boost, 0.5, 0.8));
  }

  /** Move the joints, skis and pole tips toward a body by `weight`, then solve the limbs. */
  lay(rig: DiveRig, b: Body, weight: number) {
    if (weight <= 0.001) return;
    const { j, bones } = rig;
    const k = Math.min(1, weight);
    j.hip.lerp(tA.set(0, b.hipY, b.hipZ), k);
    j.chest.lerp(
      tA.set(
        j.hip.x,
        j.hip.y + Math.cos(b.back) * bones.spine,
        j.hip.z - Math.sin(b.back) * bones.spine,
      ),
      k,
    );
    rig.look
      .lerp(tA.set(0, Math.cos(b.back * 0.6 + 0.15), -Math.sin(b.back * 0.6 + 0.15) - 0.1), k)
      .normalize();
    j.head.copy(j.chest).addScaledVector(rig.look, 0.2);
    j.shL.lerp(tA.set(j.chest.x - 0.2, j.chest.y, j.chest.z), k);
    j.shR.lerp(tA.set(j.chest.x + 0.2, j.chest.y, j.chest.z), k);
    j.hpL.lerp(tA.set(j.hip.x - 0.108, j.hip.y - bones.legDrop, j.hip.z), k);
    j.hpR.lerp(tA.set(j.hip.x + 0.108, j.hip.y - bones.legDrop, j.hip.z), k);

    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const sh = i ? j.shR : j.shL;
      const ha = i ? j.haR : j.haL;
      const hand = tB.set(s * b.handOut, j.chest.y + b.handUp, j.chest.z - b.handFwd);
      // Holding the skis brings the hands together on them.
      if (b.held > 0)
        hand.lerp(tC.set(s * 0.1, j.chest.y + b.handUp, j.chest.z - b.handFwd), b.held);
      const before = tD.copy(ha);
      const target = tC.copy(ha).lerp(hand, k);
      reach(sh, target, bones.upper, bones.fore, tA.set(s * 0.8, -0.6, 0.6), i ? j.elR : j.elL, ha);
      rig.tips[i]!.add(before.sub(ha).negate());

      // The skis: on the feet, or out front in the hands.
      const ski = rig.skis[i]!;
      const onFoot = tA.set(s * b.footOut, b.footY, j.hip.z + b.footZ);
      const inHand = tB.set(s * 0.06, ha.y - 0.05, ha.z + 0.12);
      ski.position.lerp(onFoot.lerp(inHand, b.held), k);
      eA.set(b.skiPitch, 0, b.held * s * 0.08);
      ski.quaternion.slerp(qA.setFromEuler(eA), k);

      // Feet: on the skis, or tucked up behind when the skis are in the hands.
      const an = i ? j.anR : j.anL;
      const boot = tA.set(0, 0.15, 0.03).applyQuaternion(ski.quaternion).add(ski.position);
      const free = tB.set(s * b.footOut, Math.max(0.05, b.footY + 0.15), j.hip.z + b.footZ);
      const foot = tC.copy(an).lerp(boot.lerp(free, b.held), k);
      reach(
        i ? j.hpR : j.hpL,
        foot,
        bones.thigh,
        bones.shin,
        tA.set(s * 0.06, 0.15, -1),
        i ? j.knR : j.knL,
        an,
      );
    }
  }

  /** On the sledge: throw it on ahead to break the ice, leap after it, land back on. */
  private sledThrow(rig: DiveRig, t: number) {
    const { j, bones, hull } = rig;
    // Out ahead fast, nose down into the ice, then waiting there for the rider to come down on it.
    const away =
      t < 0.18
        ? smooth(t / 0.18) * 3.2
        : t < 0.32
          ? 3.2
          : Math.max(0, 3.2 * (1 - smooth((t - 0.32) / 0.2)));
    if (hull) {
      hull.position.z -= away;
      hull.position.y += Math.sin(Math.min(1, t / 0.18) * Math.PI) * 0.5;
      hull.rotation.x +=
        t < 0.18 ? -0.5 * smooth(t / 0.18) : t < 0.32 ? -0.5 * (1 - smooth((t - 0.18) / 0.14)) : 0;
    }
    const k = fade(t, 0.4, 0.62);
    if (k <= 0.001) return;
    // The throw: chest forward, arms swinging out front. Then up off the seat with the knees tucked, reaching for it.
    const throwing = t < 0.12 ? smooth(t / 0.12) : 1 - smooth(Math.min(1, (t - 0.12) / 0.12));
    const leap =
      t < 0.1
        ? 0
        : t < 0.26
          ? smooth((t - 0.1) / 0.16)
          : 1 - smooth(Math.min(1, (t - 0.26) / 0.22));
    const lift = leap * 0.45 * k;
    for (const n of ['hip', 'chest', 'head', 'shL', 'shR', 'hpL', 'hpR'] as const) j[n].y += lift;
    const lean = throwing * 0.16 * k;
    for (const n of ['chest', 'head', 'shL', 'shR'] as const) j[n].z -= lean;
    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const ha = i ? j.haR : j.haL;
      const before = tD.copy(ha);
      const hand = tB.copy(ha);
      hand.lerp(tC.set(s * 0.28, j.chest.y + 0.25, j.chest.z - 0.7), throwing * k);
      hand.lerp(tC.set(s * 0.26, j.hip.y - 0.05, j.chest.z - 0.85 + away * 0.05), leap * k);
      reach(
        i ? j.shR : j.shL,
        hand,
        bones.upper,
        bones.fore,
        tA.set(s * 0.9, 0.1, 0.5),
        i ? j.elR : j.elL,
        ha,
      );
      rig.tips[i]!.add(before.sub(ha).negate());
      const an = i ? j.anR : j.anL;
      const foot = tC.copy(an).lerp(tA.set(s * 0.16, j.hip.y - 0.32, j.hip.z - 0.12), leap * k);
      reach(
        i ? j.hpR : j.hpL,
        foot,
        bones.thigh,
        bones.shin,
        tA.set(s * 0.18, 1, 0),
        i ? j.knR : j.knL,
        an,
      );
    }
  }
}
