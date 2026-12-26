// How the turning and the slides feel, in numbers, ridden by somebody on a keyboard: full left, nothing or full right, a
// fifth of a second behind what they see. Run: npx esbuild scripts/steer-test.ts --bundle --platform=node --outfile=node_modules/.tmp/steer-test.cjs && node node_modules/.tmp/steer-test.cjs
import * as THREE from 'three';
import { HARDNESS, Rider, Solids, type RiderEvent } from '../src/alpine/rider';
import type { Field } from '../src/alpine/field';
import { SkiPhysics } from '../src/SkiPhysics';
import { KeyStick } from '../src/steer';
import { setCourse, trackCenter } from '../src/terrain';
import { TRACKS } from '../src/tracks';

const DT = 1 / 120;
const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** An even slope, so nothing but the steering is being measured. */
const FALL = 0.3;
const up = new THREE.Vector3(0, 1, -FALL).normalize();
const plane = { height: (_x: number, z: number) => z * FALL, base: (_x: number, z: number) => z * FALL, normal: (_x: number, _z: number, out: THREE.Vector3) => out.copy(up), maskAt: () => 0, onLip: () => false } as unknown as Field;

interface Bench {
  /** Metres down the hill, metres to the right of the middle, and the way it is moving, right positive. */
  read(): { s: number; x: number; way: number; speed: number; skis: number };
  step(key: number, slide: boolean): void;
  /** `lane` picks another stretch of the run, where there is more than one. */
  start(speed: number, lane?: number): void;
  /** Set the speed without touching the way it goes. */
  hold(speed: number): void;
}

function open(): Bench {
  const r = new Rider(plane, new Solids());
  r.rule = HARDNESS.normal;
  let keys = new KeyStick();
  const events: RiderEvent[] = [];
  return {
    start(v) {
      r.place(0, 0, 0, v);
      keys = new KeyStick();
    },
    hold: (v) => void (r.speed > 1 && r.vel.multiplyScalar(v / r.speed)),
    read: () => ({ s: -r.at.z, x: r.at.x, way: -Math.atan2(-r.vel.x, -r.vel.z), speed: r.speed, skis: -r.yaw }),
    step: (key, slide) => r.step(DT, { steer: keys.step(DT, key), tuck: false, brake: slide, jump: false, boost: false, flip: 0, grab: 0 }, events),
  };
}

function race(): Bench {
  setCourse({ ...TRACKS[0]!, sections: [] });
  const p = new SkiPhysics();
  let keys = new KeyStick();
  let from = 70;
  const run = (s: number) => -Math.atan2(trackCenter(s) - trackCenter(s + 8), 8);
  return {
    start(v, lane = 0) {
      from = 70 + lane * 170;
      p.reset(from, 0, v);
      keys = new KeyStick();
    },
    hold: (v) => {
      const k = p.speed > 1 && p.grounded ? v / p.speed : 1;
      p.vx *= k;
      p.vy *= k;
      p.vz *= k;
    },
    read: () => ({ s: p.distance - from, x: p.x - trackCenter(p.distance), way: wrap(-Math.atan2(-p.vx, -p.vz) - run(p.distance)), speed: p.speed, skis: wrap(-p.yaw - run(p.distance)) }),
    step: (key, slide) => {
      p.step(DT, { steer: keys.step(DT, key), pitch: 0, jump: false, brake: slide });
      if (p.dead) p.reset(p.distance + 6, p.x - trackCenter(p.distance), 24);
    },
  };
}

const go = (b: Bench, secs: number, key: number, slide = false, each?: () => void) => {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    b.step(key, slide);
    each?.();
  }
};

/**
 * Follow a weaving line the way a person does: look at a spot ahead, and hold a key until you are pointed at it. They
 * know roughly how fast they are turning, so they let go a little early. The speed is held, so only the steering counts.
 */
function follow(b: Bench, wide: number, long: number, secs: number, slides: boolean, speed: number, lane: number) {
  b.start(speed, lane);
  const line = (s: number) => wide * Math.sin((s / long) * Math.PI * 2);
  const seen: { aim: number; way: number; rate: number; bend: number }[] = [];
  let key = 0;
  let held = 0;
  let presses = 0;
  let sum = 0;
  let worst = 0;
  let last = 0;
  let count = 0;
  let sliding = false;
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    const { s, x, way } = b.read();
    const look = speed * 0.85;
    const aim = Math.atan2(line(s + look) - x, look);
    const slope = (d: number) => Math.atan((line(s + d + 1) - line(s + d - 1)) / 2);
    seen.push({ aim, way, rate: wrap(way - last) / DT, bend: (Math.abs(slope(speed * 0.6) - slope(speed * 0.1)) / 0.5) });
    last = way;
    const now = seen[Math.max(0, i - Math.round(0.2 / DT))]!;
    const off = wrap(now.aim - now.way) - now.rate * 0.16;
    held += DT;
    const want = Math.abs(off) > (key ? 0.03 : 0.09) ? Math.sign(off) : 0;
    if (want !== key && held > 0.06) {
      if (want) presses++;
      key = want;
      held = 0;
    }
    sliding = slides && now.bend > (sliding ? 0.5 : 0.9);
    b.step(key, sliding);
    b.hold(speed);
    if (i > 1.5 / DT) {
      const e = line(s) - x;
      sum += e * e;
      count++;
      worst = Math.max(worst, Math.abs(e));
    }
  }
  return { off: +Math.sqrt(sum / count).toFixed(2), worst: +worst.toFixed(1), presses: +(presses / secs).toFixed(1) };
}

const mean = (v: number[]) => v.reduce((a, c) => a + c, 0) / v.length;
function weave(b: Bench, wide: number, long: number, secs: number, slides: boolean, speed: number) {
  const all = [0, 1, 2, 3, 4].map((lane) => follow(b, wide, long + lane * 1.5, secs, slides, speed, lane));
  return { off: mean(all.map((a) => a.off)).toFixed(2), worst: Math.max(...all.map((a) => a.worst)), presses: mean(all.map((a) => a.presses)).toFixed(1) };
}

for (const [name, b] of [['open mountain', open()], ['race', race()]] as const) {
  const turned = (secs: number) => {
    b.start(24);
    go(b, 0.3, 0);
    const from = b.read().way;
    go(b, secs, 1);
    const end = b.read().way;
    go(b, 0.35, 0);
    return `${Math.round(wrap(end - from) * DEG)}° then ${Math.round(wrap(b.read().way - from) * DEG)}°`;
  };
  console.log(`\n${name} at 86 km/h`);
  console.log(`  tap 0.08 s ${turned(0.08)} | 0.2 s ${turned(0.2)} | 0.5 s ${turned(0.5)} | 1 s ${turned(1)}`);

  // Slides: how fast the path bends when pulled tight, left alone and opened out, how jerky that is, and where letting go sends you.
  const rates: number[] = [];
  for (const after of [1, 0, -1]) {
    b.start(24);
    go(b, 0.3, 0);
    go(b, 0.7, 1, true);
    const from = b.read().way;
    go(b, 0.25, after, true);
    rates.push(Math.round((wrap(b.read().way - from) * DEG) / 0.25));
  }
  b.start(24);
  go(b, 0.3, 0);
  let last = b.read().way;
  let rate = 0;
  let jerk = 0;
  go(b, 1, 1, true, () => {
    const w = b.read().way;
    const now = wrap(w - last) / DT;
    jerk = Math.max(jerk, (Math.abs(now - rate) / DT) * DEG);
    rate = now;
    last = w;
  });
  const out = b.read();
  go(b, 0.35, 0);
  const free = b.read();
  console.log(`  slide: tighter ${rates[0]}°/s, neutral ${rates[1]}°/s, opened out ${rates[2]}°/s | after 1 s: path ${Math.round(out.way * DEG)}°, skis ${Math.round(out.skis * DEG)}°, let go and it throws you ${Math.round(wrap(free.way - out.way) * DEG)}° | jerk ${Math.round(jerk / 100) / 10}k°/s²`);
  const show = (w: ReturnType<typeof weave>) => `off ${w.off} m, worst ${w.worst} m, ${w.presses} presses/s`;
  const v = name === 'race' ? 32 : 24;
  console.log(`  easy weave:   ${show(weave(b, 6, 110, 14, false, v))}`);
  console.log(`  quick slalom: ${show(weave(b, 4, 66, 14, false, v))}`);
  console.log(`  tight bends, edges only: ${show(weave(b, 13, 100, 14, false, v))}`);
  console.log(`  tight bends, drifting:   ${show(weave(b, 13, 100, 14, true, v))}`);
}
