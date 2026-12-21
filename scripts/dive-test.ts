// Headless checks for the nosedive save and the ice dive.
// Run: npx esbuild scripts/dive-test.ts --bundle --platform=node --outfile=node_modules/.tmp/dive.cjs && node node_modules/.tmp/dive.cjs
import { SkiPhysics, type SkiInput, type SkiEvent } from '../src/SkiPhysics';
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

/** Drop the rider out of the sky nose-first at `s`, press the key at `pressAt` of the save window (or never), and ride on. */
function nosedive(s: number, pressAt: number | null, key: 'dive' | 'pull', secs = 6, sled = false) {
  const me = new SkiPhysics();
  me.daring = true;
  me.sled = sled;
  me.reset(s, 0, 30);
  me.y += 16;
  me.grounded = false;
  me.vy = -3;
  me.pitch = me.slopeAngle() - 1.3;
  const events: SkiEvent[] = [];
  let pressed = false;
  let crashed = '';
  const speeds: number[] = [];
  const start = me.distance;
  let landedAt = -1;
  for (let t = 0; t < secs && !me.dead; t += DT) {
    const input: SkiInput = { steer: 0, pitch: 0, flip: 0 };
    if (landedAt >= 0) Object.assign(input, { steer: drive(me).steer });
    if (!pressed && pressAt !== null && me.saveCue >= pressAt) {
      pressed = true;
      if (key === 'dive') input.dive = true;
      else input.pitch = 1;
    }
    for (const e of me.step(DT, input)) {
      events.push(e);
      if (e.type === 'crash') crashed = e.reason;
      if (
        (e.type === 'save' || e.type === 'land' || e.type === 'touch' || e.type === 'crash') &&
        landedAt < 0
      )
        landedAt = t;
    }
    if (landedAt >= 0 && Math.abs(t - landedAt - Math.round(t - landedAt)) < DT / 2)
      speeds.push(kmh(me.speed));
    if (![me.x, me.y, me.z, me.speed].every(Number.isFinite)) throw new Error('NaN');
  }
  return { me, events, crashed, speeds, gained: me.distance - start };
}

const track = TRACKS[0]!;
setCourse(track);
console.log(`\nNOSEDIVE on ${track.id}`);
const quiet = 700; // a plain stretch
const none = nosedive(quiet, null, 'dive');
check(none.crashed === 'landing', `no save: crashed (${none.crashed || 'stood'})`);
const window = none.events.some((e) => e.type === 'saveWindow');
check(window, 'save window opened');
for (const at of [0.1, 0.5, 0.8]) {
  const r = nosedive(quiet, at, 'dive');
  const save = r.events.find((e) => e.type === 'save') as
    | Extract<SkiEvent, { type: 'save' }>
    | undefined;
  console.log(
    `  press at ${at}: ${save ? `saved, timing ${save.timing.toFixed(2)}, burst ${kmh(save.burst)} km/h` : 'NO SAVE'}${r.crashed ? `, crashed ${r.crashed}` : ''}; km/h each second ${r.speeds.join(' ')}; ${r.gained.toFixed(0)} m in 6 s`,
  );
  check(!!save && !r.crashed, `press at ${at}: saved without crashing`);
  if (save)
    check(
      kmh(save.burst) >= 399 && kmh(save.burst) <= 501,
      `burst ${kmh(save.burst)} km/h in 400-500`,
    );
  check((r.speeds[4] ?? 999) < 300, `back under 300 km/h after 4 s (${r.speeds[4]})`);
}
const pull = nosedive(quiet, 0.7, 'pull');
check(
  pull.events.some((e) => e.type === 'save'),
  'pulling back also saves',
);
const sledSave = nosedive(quiet, 0.7, 'dive', 6, true);
check(
  sledSave.events.some((e) => e.type === 'save') && !sledSave.crashed,
  'saves on the sledge too',
);

// Two saves back to back: the second saves you but does not fling.
{
  const me = new SkiPhysics();
  me.daring = true;
  let bursts = 0;
  let saves = 0;
  for (const s of [700, 900]) {
    const keep = { points: me.points };
    me.reset(s, 0, 30);
    me.points = keep.points;
    me.y += 16;
    me.grounded = false;
    me.vy = -3;
    me.pitch = me.slopeAngle() - 1.3;
    for (let t = 0, pressed = false; t < 3 && !me.dead; t += DT) {
      const go = !pressed && me.saveCue > 0.7;
      if (go) pressed = true;
      for (const e of me.step(DT, { steer: 0, pitch: 0, flip: 0, dive: go }))
        if (e.type === 'save') {
          saves++;
          if (e.burst > 0) bursts++;
        }
    }
  }
  // reset() clears the cooldown between runs, so this only proves both saved.
  check(saves === 2, `two saves in a row both save (${saves}, ${bursts} flung)`);
}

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
