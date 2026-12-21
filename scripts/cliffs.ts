// Every cliff on every course, ridden off at a range of speeds. Run:
// npx esbuild scripts/cliffs.ts --bundle --platform=node --outfile=node_modules/.tmp/cliffs.cjs && node node_modules/.tmp/cliffs.cjs [track-id]
import { SkiPhysics } from '../src/SkiPhysics';
import { drive } from '../src/bot';
import { setCourse, OUTRUN, ACT_LEN } from '../src/terrain';
import { TRACKS, HUNT, dailyTrack, dayNumber } from '../src/tracks';

const DT = 1 / 120;
const only = process.argv[2];
const courses = [...TRACKS, HUNT, dailyTrack(dayNumber()), OUTRUN].filter((t) => !only || t.id === only);
let bad = 0;
for (const track of courses) {
  setCourse(track);
  const drops = track.length === Infinity ? [{ type: 'drop' as const, s: 1132 + ACT_LEN, len: 78, deep: 32 }] : track.sections.filter((x) => x.type === 'drop');
  for (const d of drops) {
    const row: string[] = [];
    for (const v of [18, 26, 34, 42, 50]) {
      const p = new SkiPhysics();
      p.daring = true;
      p.reset(d.s - 70, 0, v);
      let air = 0;
      let longest = 0;
      let landed = '';
      let crash = '';
      let peak = 0;
      for (let t = 0; t < 20 && p.distance < d.s + d.len + 30; t += DT) {
        // Hold the speed to the lip, as if the rider came in at it.
        if (p.distance < d.s - 3) p.scaleVelocity(v / Math.max(1, p.speed));
        const ev = p.step(DT, { ...drive(p), brake: false, flip: 0 });
        if (!p.grounded) {
          air += DT;
          peak = Math.max(peak, p.clearance);
        } else if (air > 0) {
          longest = Math.max(longest, air);
          air = 0;
        }
        for (const e of ev) {
          if (e.type === 'land' && p.distance > d.s) landed = e.quality;
          if (e.type === 'crash') crash = e.reason;
        }
        if (p.dead) break;
      }
      if (crash) bad++;
      row.push(`v${v}: air ${longest.toFixed(1)}s peak ${peak.toFixed(0)}m ${crash ? 'CRASH ' + crash : landed || 'no-land'} out ${p.speed.toFixed(0)}`);
    }
    console.log(`${track.id.padEnd(14)} drop@${d.s} deep ${d.deep} len ${d.len} | ${row.join(' | ')}`);
  }
}
console.log(bad ? `${bad} crashes` : 'no crashes');
