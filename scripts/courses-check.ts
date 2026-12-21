// Course sanity: sections clear of each other, how hard the run swings, and each secret lane against the run beside it.
// npx esbuild scripts/courses-check.ts --bundle --platform=node --outfile=node_modules/.tmp/courses.cjs && node node_modules/.tmp/courses.cjs
import { SkiPhysics } from '../src/SkiPhysics';
import { drive } from '../src/bot';
import { setCourse, trackCenter, halfAt, rimHeight, secretAt, secretPlan, sectionAt, type Section } from '../src/terrain';
import { TRACKS, HUNT, dailyTrack, dayNumber, type Track } from '../src/tracks';

const DT = 1 / 120;
const room = (x: Section): [number, number] => {
  const before = x.type === 'drop' ? 45 : x.type === 'lake' ? 35 : x.type === 'ravine' ? 25 : 20;
  const after = x.type === 'drop' ? 25 : x.type === 'routes' ? 60 : x.type === 'lake' ? 30 : 15;
  return [x.s - before, x.s + x.len + after];
};
let problems = 0;
const flag = (m: string) => {
  problems++;
  console.log('  !! ' + m);
};

function laneTime(track: Track, x: Section, lane: boolean): { time: number; out: number; crash: string } {
  const p = new SkiPhysics();
  p.daring = true;
  p.reset(x.s - 60, 0, 34);
  let t = 0;
  let crash = '';
  for (; t < 30 && p.distance < x.s + x.len + 25; t += DT) {
    const d = drive(p);
    let steer = d.steer;
    if (lane) {
      const s = p.distance;
      const look = Math.max(10, p.speed * 0.5);
      const at = secretAt(s + look);
      const plan = secretPlan(x);
      const edge = trackCenter(s + look) + plan.side * (halfAt(s + look) - 2.5);
      const target = at ? at.x : edge;
      steer = Math.max(-1, Math.min(1, (Math.atan2(target - p.x, look) + p.yaw) * 3));
    }
    for (const e of p.step(DT, { steer, pitch: d.pitch, jump: false, brake: false })) if (e.type === 'crash') crash = e.reason;
    if (p.dead) break;
  }
  return { time: t, out: p.speed, crash };
}

const all = [...TRACKS, HUNT, ...Array.from({ length: 7 }, (_, i) => dailyTrack(dayNumber() + i))];
for (const track of all) {
  setCourse(track);
  console.log(`${track.id} (${track.length} m)`);
  const list = [...track.sections].sort((a, b) => a.s - b.s);
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      // A secret lane is meant to cut across bends, and The Collapse's runs through its canyon.
      if ([a.type, b.type].includes('secret') && [a.type, b.type].some((k) => k === 'bends' || k === 'canyon')) continue;
      const [a0, a1] = room(a);
      const [b0, b1] = room(b);
      if (a0 < b1 && b0 < a1) flag(`${a.type}@${a.s} overlaps ${b.type}@${b.s}`);
    }
  for (const p of track.peaks) for (const x of list) {
    const [x0, x1] = room(x);
    if (p - 60 < x1 && p + 40 > x0 && x.type !== 'secret') flag(`peak@${p} crowds ${x.type}@${x.s}`);
  }
  const last = list[list.length - 1]!;
  if (last.s + last.len > track.length - 90) flag(`${last.type}@${last.s} runs into the finish`);
  let steep = 0;
  let path = 0;
  for (let s = 0; s < track.length; s += 1) {
    const k = trackCenter(s + 0.5) - trackCenter(s - 0.5);
    steep = Math.max(steep, Math.abs(k));
    path += Math.hypot(1, k);
    if (s % 5 === 0) for (const o of [-30, 0, 30]) if (!Number.isFinite(rimHeight(trackCenter(s) + o, -s))) flag(`NaN at ${s}`);
  }
  let swing = 0;
  for (let s = 0; s < track.length; s += 5) swing = Math.max(swing, Math.abs(trackCenter(s)));
  console.log(`  sharpest heading ${((Math.atan(steep) * 180) / Math.PI).toFixed(0)} deg, swings out ${swing.toFixed(0)} m, run is ${((path / track.length - 1) * 100).toFixed(0)}% longer than straight`);
  for (const x of list.filter((k) => k.type === 'secret')) {
    const plan = secretPlan(x);
    const run = laneTime(track, x, false);
    const lane = laneTime(track, x, true);
    let inside = 0;
    for (let s = x.s; s < x.s + x.len; s += 2) {
      const l = secretAt(s);
      if (l && l.w > 0.9 && Math.abs(l.x - trackCenter(s)) < halfAt(s) + 4 + 4.4) inside++;
    }
    const gain = run.time - lane.time;
    console.log(`  secret@${x.s} ${x.kind} side ${x.side} push ${plan.push.toFixed(0)} m | run ${run.time.toFixed(2)}s ${run.crash} | lane ${lane.time.toFixed(2)}s ${lane.crash} out ${lane.out.toFixed(0)} vs ${run.out.toFixed(0)} | gain ${gain.toFixed(2)}s`);
    if (inside) flag(`secret@${x.s} touches the run in ${inside} spots`);
    if (lane.crash) flag(`secret@${x.s} lane rider crashed: ${lane.crash}`);
    if (gain < 0.3) flag(`secret@${x.s} is not a faster bet (${gain.toFixed(2)} s)`);
  }
  for (const k of list.filter((k) => k.type === 'lake')) {
    for (const other of ['drop', 'bends', 'secret', 'routes'] as const) if (sectionAt(other, k.s + k.len / 2, k.len / 2 + 30)) flag(`lake@${k.s} too close to ${other}`);
  }
}
console.log(problems ? `${problems} problems` : 'all clear');
