// Headless checks for landing hands off and the ice dive.
// Run: npx esbuild scripts/dive-test.ts --bundle --platform=node --outfile=node_modules/.tmp/dive.cjs && node node_modules/.tmp/dive.cjs
import { SkiPhysics } from '../src/SkiPhysics';
import { drive } from '../src/bot';
import { course, curtainS, lakeAt, secretAt, setCourse } from '../src/terrain';
import { TRACKS } from '../src/tracks';

const DT = 1 / 120;
const kmh = (v: number) => Math.round(v * 3.6);
const fail: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) fail.push(what);
  console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`);
};

/** Drop the rider out of the sky tipped over by `tip` radians, hands off, and ride on. */
function drop(s: number, tip: number, sled = false) {
  const me = new SkiPhysics();
  me.daring = true;
  me.sled = sled;
  me.reset(s, 0, 30);
  me.y += 16;
  me.grounded = false;
  me.vy = -3;
  me.pitch = me.slopeAngle() + tip;
  const before = me.speed;
  let crashed = '';
  let error = 0;
  let top = 0;
  let down = false;
  for (let t = 0; t < 4 && !me.dead; t += DT) {
    if (!me.grounded && !down) error = me.landingError();
    for (const e of me.step(DT, { steer: down ? drive(me).steer : 0, pitch: 0, flip: 0 })) {
      if (e.type === 'crash') crashed = e.reason;
      if (e.type === 'land' || e.type === 'touch') down = true;
    }
    if (down) top = Math.max(top, me.speed);
    if (![me.x, me.y, me.z, me.speed].every(Number.isFinite)) throw new Error('NaN');
  }
  return { crashed, error, before, top };
}

const track = TRACKS[0]!;
setCourse(track);
console.log(`\nLANDING HANDS OFF on ${track.id}`);
const quiet = 700; // a plain stretch
for (const sled of [false, true])
  for (const tip of [-1.7, -1.3, -0.8, 0.8, 1.3, 1.7]) {
    const r = drop(quiet, tip, sled);
    const how = `${sled ? 'sledge' : 'skis'} ${tip < 0 ? 'nose down' : 'nose up'} ${Math.abs(tip)}`;
    console.log(`  ${how}: met the snow ${r.error.toFixed(2)} off, ${kmh(r.before)} -> top ${kmh(r.top)} km/h ${r.crashed}`);
    check(!r.crashed, `${how}: landed on their feet`);
    check(kmh(r.top) < 260, `${how}: no burst of speed (${kmh(r.top)} km/h)`);
  }
check(drop(quiet, Math.PI).crashed === 'landing', 'flat on their back is still a fall');

// --- Lake dive --------------------------------------------------------------------------------------------------
function lakeRun(sled: boolean, mode: 'air' | 'stomp', jumpUnder: boolean) {
  const lake = course.sections.find((x) => x.type === 'lake')!;
  const s = lake.s + 35;
  const me = new SkiPhysics();
  me.daring = true;
  me.sled = sled;
  me.reset(s, 0, 30);
  if (mode === 'air') {
    me.y += 4;
    me.grounded = false;
    me.vy = -6;
  }
  const seen: string[] = [];
  let deepest = 0;
  let peak = 0;
  const before = me.speed;
  let held = true;
  for (let t = 0; t < 3 && !me.dead; t += DT) {
    const jump =
      jumpUnder &&
      ((me.plunge && !me.plunge.sled && me.plunge.t > 0.3 && me.plunge.t < 0.32) ||
        (me.thrownAgo > 0.2 && me.thrownAgo < 0.21));
    const ev = me.step(DT, { steer: 0, pitch: 0, dive: held && t < 0.5, jump: !!jump });
    for (const e of ev) seen.push(e.type);
    if (me.plunge && !me.plunge.sled) deepest = Math.max(deepest, me.clearance === 0 ? 0 : 0);
    if (me.plunge && !me.plunge.sled) deepest = Math.min(deepest, me.y - (me.y + 0));
    peak = Math.max(peak, me.clearance);
    if (t > 0.5) held = false;
    if (![me.x, me.y, me.z, me.speed].every(Number.isFinite)) throw new Error('NaN');
  }
  return { me, seen, before, after: me.speed, peak, dead: me.dead, lakeHere: lakeAt(s) };
}
console.log(`\nLAKE DIVE on ${track.id}`);
for (const sled of [false, true]) {
  for (const mode of ['air', 'stomp'] as const) {
    const r = lakeRun(sled, mode, true);
    const dived = r.seen.includes('iceDive');
    const boosted = r.seen.includes('diveBoost');
    console.log(
      `  ${sled ? 'sledge' : 'skis'} ${mode}: ${r.seen.filter((t) => ['iceDive', 'diveOut', 'diveBoost', 'crash', 'land', 'touch'].includes(t)).join(' > ')}; ${kmh(r.before)} -> ${kmh(r.after)} km/h, peak air ${r.peak.toFixed(1)} m`,
    );
    check(dived && !r.dead, `${sled ? 'sledge' : 'skis'} ${mode}: dived through and stayed up`);
    check(boosted, `${sled ? 'sledge' : 'skis'} ${mode}: boost-up fired`);
  }
}

// --- Curtain ram (secret lane) ----------------------------------------------------------------------------------
console.log('\nCURTAIN RAM');
for (const sled of [false, true]) {
  for (const held of [false, true]) {
    const t2 = TRACKS.find((t) => t.sections.some((x) => x.type === 'secret'))!;
    setCourse(t2);
    const lane = course.sections.find((x) => x.type === 'secret')!;
    const me = new SkiPhysics();
    me.daring = true;
    me.sled = sled;
    // Into the lane at 18 m/s, under the 24 m/s the pane needs on its own.
    const plan = secretAt(lane.s + lane.len / 2)!.plan;
    const wall = curtainS(plan);
    const start = wall - 22;
    const at = secretAt(start)!;
    me.reset(start, at.x - (course.sections.length ? 0 : 0) - 0, 18);
    me.x = at.x;
    const result: string[] = [];
    const offs: string[] = [];
    for (let t = 0; t < 8 && !me.dead && result.length < 1; t += DT) {
      const here = secretAt(me.distance);
      const steer = here ? Math.max(-1, Math.min(1, (here.x - me.x) * 0.5)) : 0;
      for (const e of me.step(DT, { steer, pitch: 0, dive: held }))
        if (e.type === 'curtain')
          result.push(e.broke ? `broke at ${kmh(me.speed)} km/h` : 'bounced');
      if (Math.abs(me.distance - wall) < 0.6)
        offs.push(
          `${(me.x - (secretAt(me.distance)?.x ?? NaN)).toFixed(1)}/${me.clearance.toFixed(1)}`,
        );
      if (me.speed < 18) me.push(18 - me.speed);
      if (me.speed > 19) me.push(18 - me.speed);
    }
    const side = `start ${start.toFixed(0)}, pane ${wall.toFixed(0)}, reached ${me.distance.toFixed(0)}, off/clear at pane ${offs.join(' ')}`;
    console.log(
      `  ${sled ? 'sledge' : 'skis'} ${held ? 'holding dive' : 'no key'} at ~65 km/h: ${result[0] ?? 'never reached the pane (' + side + ')'}`,
    );
    check(
      held ? (result[0] ?? '').startsWith('broke') : result[0] === 'bounced',
      `${sled ? 'sledge' : 'skis'} ${held ? 'rams through' : 'bounces off'} at 65 km/h`,
    );
  }
}

setCourse(track);
console.log(fail.length ? `\n${fail.length} FAILED:\n  ${fail.join('\n  ')}` : '\nall passed');
