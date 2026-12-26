// Headless playtest. Run: npx esbuild scripts/playtest.ts --bundle --platform=node --outfile=node_modules/.tmp/playtest.cjs && node node_modules/.tmp/playtest.cjs
import { Avalanche } from '../src/Avalanche';
import { RIVALS, Rival } from '../src/Rival';
import { SkiPhysics, type SkiInput } from '../src/SkiPhysics';
import { drive } from '../src/bot';
import { KeyStick } from '../src/steer';
import { TalonRun } from '../src/TalonRun';
import { PEAK_RUN, peakNear, risen, setCourse } from '../src/terrain';
import { TRACKS as CAREER, dailyTrack, dayNumber, paceDistance } from '../src/tracks';

const DAYS = only() === 'days' ? 24 : 0;
const TRACKS = DAYS ? Array.from({ length: DAYS }, (_, i) => dailyTrack(dayNumber() + i)) : CAREER;
function only() {
  return process.argv[2];
}

const FALL_TIME = 2.5;

const DT = 1 / 120;
type Rider = (p: SkiPhysics, t: number) => SkiInput;

/** Key-press steering (full left, nothing, full right) that lags behind what the eyes see. */
const raisePeaks = (s: number) => {
  const peak = peakNear(s, 190);
  if (peak && s < peak.s - PEAK_RUN) risen.set(peak.s, Math.min(1, (risen.get(peak.s) ?? 0) + DT / 1.4));
};

function human(delay: number, error: number, jumps = 1): () => Rider {
  return () => {
    const seen: SkiInput[] = [];
    let wander = 0;
    const keys = new KeyStick();
    return (p, t) => {
      const d = drive(p);
      wander = Math.sin(t * 1.7) * error + Math.sin(t * 4.1) * error * 0.5;
      const push = d.steer + wander;
      seen.push({ steer: Math.abs(push) < 0.6 ? 0 : Math.sign(push), pitch: 0, jump: !!d.jump && Math.sin(t * 91) < jumps * 2 - 1 });
      const n = Math.round(delay / DT);
      // Jumps are anticipated, steering is reactive.
      const then = seen[seen.length - 1 - n] ?? { steer: 0, pitch: 0 };
      // Through the same key handling as the game.
      return { ...then, steer: keys.step(DT, then.steer), jump: seen[seen.length - 1]!.jump };
    };
  };
}

const riders: Record<string, () => Rider> = {
  perfect: () => (p) => drive(p),
  'good player': human(0.18, 0.15),
  'average player': human(0.25, 0.35, 0.9),
  beginner: human(0.35, 0.6, 0.75),
  'holds nothing': () => () => ({ steer: 0, pitch: 0 }),
  'only jumps': () => (p) => ({ steer: 0, pitch: 0, jump: drive(p).jump }),
};

if (!only())
for (const [name, make] of Object.entries(riders)) {
  const ride = make();
  risen.clear();
  const me = new SkiPhysics();
  const slide = new Avalanche();
  const rivals = RIVALS.map((s, i) => new Rival(s, i));
  rivals.forEach((r) => r.reset());
  const n: Record<string, number> = {};
  const count = (k: string) => (n[k] = (n[k] ?? 0) + 1);
  const places = [0, 0, 0, 0];
  const down = rivals.map(() => false);
  const at: Record<number, number> = {};
  let end = 'survived';
  let top = 0;
  let closest = Infinity;
  let t = 0;
  for (; t < 180 && !me.dead; t += DT) {
    SkiPhysics.hazards = slide.boulders;
    raisePeaks(me.distance);
    for (const e of me.step(DT, ride(me, t))) {
      count(e.type === 'land' ? e.quality : e.type);
      if (e.type === 'crash') end = e.reason;
    }
    const wave = slide.step(DT, me.distance, me.grounded ? 0 : me.clearance, me.surf > 0);
    me.crestReady = slide.under && slide.distance > me.distance + 4;
    if (wave) count(wave);
    if (slide.active) {
      closest = Math.min(closest, me.distance - slide.distance);
      if (slide.distance > me.distance && !slide.under) {
        me.dead = true;
        end = 'avalanche';
      }
    }
    rivals.forEach((r, i) => {
      r.step(DT, me.distance, me.speed, slide.active ? slide.distance : -Infinity);
      if (r.skier.dead && !down[i]) count('cpuCrash');
      down[i] = r.skier.dead;
      if (![r.skier.x, r.skier.y, r.skier.z].every(Number.isFinite)) throw new Error('rival NaN');
    });
    places[rivals.filter((r) => r.skier.distance > me.distance).length]!++;
    if (![me.x, me.y, me.z, me.speed].every(Number.isFinite)) throw new Error(`${name}: NaN at ${t}`);
    top = Math.max(top, me.speed);
    for (const m of [500, 1000, 2000, 3000]) if (me.distance > m) at[m] ??= Math.round(t);
  }
  const total = places.reduce((a, b) => a + b, 0);
  console.log(
    `\n${name}: ${end} at ${me.distance.toFixed(0)}m, ${t.toFixed(0)}s, avg ${(me.distance / t).toFixed(0)} top ${top.toFixed(0)} m/s, score ${me.score}, best trick ${me.bestTrick || '-'}`,
  );
  console.log(`  places ${places.map((p) => `${Math.round((p / total) * 100)}%`).join(' ')} | closest avalanche ${closest.toFixed(0)}m | splits ${JSON.stringify(at)}`);
  console.log(`  ${JSON.stringify(n)}`);
}

for (const sled of process.env.WHY ? [false] : [false, true]) {
console.log(`\nRACES on ${sled ? 'SLEDGE' : 'SKIS'} (seconds, place, falls)`);
// One track by id, or all of them.
for (const track of TRACKS.filter((t) => !process.argv[3] || t.id === process.argv[3])) {
  setCourse(track);
  const row: string[] = [];
  for (const name of ['perfect', 'good player', 'average player', 'beginner', 'holds nothing']) {
    const ride = riders[name]!();
    risen.clear();
    const me = new SkiPhysics();
    me.sled = sled;
    me.daring = true; // the rules a person plays by
    const slide = new Avalanche();
    const rivals = RIVALS.map((s, i) => new Rival(s, i));
    rivals.forEach((r) => r.reset());
    let t = 0;
    let falls = 0;
    const why: string[] = [];
    // The eagle at each chasm: the better you are, the surer you are to catch its talons.
    const talons = new TalonRun();
    const sure = ({ perfect: 1, 'good player': 1, 'average player': 0.75, beginner: 0.45 } as Record<string, number>)[name] ?? 0;
    let down = 0;
    while (me.distance < track.length && t < 200) {
      t += DT;
      SkiPhysics.hazards = slide.boulders;
    raisePeaks(me.distance);
      if (me.dead) {
        down += DT;
        if (down > FALL_TIME) {
          down = 0;
          me.getUp();
          slide.fallBack(me.distance);
        }
      } else {
        const input = ride(me, t);
        // Everybody but the one who does nothing opens the glider off a cliff.
        const caught = talons.canGrab(me) && Math.abs(Math.sin(Math.floor(me.distance / 400) * 12.9898 + name.length * 7.233)) < sure;
        const grabbed = talons.press(me, caught, []);
        if (grabbed) input.jump = false;
        for (const e of me.step(DT, { ...input, flip: 0, brake: input.brake || (name !== 'holds nothing' && !me.grounded && me.clearance > 34) })) {
          if (e.type === 'crash' && process.env.WHY && /average|beginner/.test(name)) {
            const at = track.sections?.find((x) => me.distance >= x.s - 15 && me.distance < x.s + x.len + 15);
            why.push(`${name[0]}:${e.reason}@${me.distance | 0}${at ? '/' + at.type : ''}`);
          }
        }
        talons.step(me);
        slide.step(DT, me.distance, me.grounded ? 0 : me.clearance, me.surf > 0);
        me.crestReady = slide.under && slide.distance > me.distance + 4;
        if (slide.active && slide.distance > me.distance && !slide.under && me.surf <= 0) me.kill('avalanche');
        if (me.dead) falls++;
      }
      rivals.forEach((r, i) => r.step(DT, me.distance, me.speed, -Infinity, paceDistance(t, track.pace[i]!, track.length)));
    }
    const place = 1 + rivals.filter((r) => r.skier.distance >= track.length).length;
    row.push(`${name} ${t.toFixed(1)}s P${place} x${falls}${why.length ? " [" + why.join(" ") + "]" : ""}`);
  }
  console.log(`${track.name.padEnd(14)} ${track.pace.join('/')}  |  ${row.join('  |  ')}`);
}
}
