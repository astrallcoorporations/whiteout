// Headless check of the eagle glides and boss jumps. Run:
// npx esbuild scripts/setpieces-race.ts --bundle --platform=node --outfile=node_modules/.tmp/sp.cjs && node node_modules/.tmp/sp.cjs
import { SkiPhysics } from '../src/SkiPhysics';
import { TalonRun } from '../src/TalonRun';
import { drive } from '../src/bot';
import { risen, setCourse } from '../src/terrain';
import { HUNT, TRACKS } from '../src/tracks';

const DT = 1 / 120;
for (const track of [...TRACKS, HUNT]) {
  setCourse(track);
  const pieces = track.sections.filter((x) => x.type === 'chasm' || x.type === 'boss');
  const out: string[] = [];
  for (const grab of [false, true]) {
    risen.clear();
    const me = new SkiPhysics();
    me.daring = true;
    const talons = new TalonRun();
    let t = 0;
    let falls = 0;
    let down = 0;
    const notes: string[] = [];
    while (me.distance < track.length && t < 240) {
      t += DT;
      if (me.dead) {
        if ((down += DT) > 2.5) {
          down = 0;
          me.getUp();
        }
        continue;
      }
      const input = drive(me);
      const ev: ReturnType<TalonRun['step']> = [];
      // The grabbing bot presses jump at the perfect moment, then lets the eagle drop it.
      const k = track.sections.find((x) => x.type === 'chasm' && me.distance > x.s - 8 && me.distance < x.s);
      const grabbed = grab && !!k && talons.press(me, true, ev);
      for (const e of me.step(DT, { ...input, jump: grabbed ? false : input.jump })) {
        if (e.type === 'crash') {
          falls++;
          notes.push(`crash ${e.reason}@${Math.round(me.distance)}`);
        }
        if (e.type === 'boss' && e.phase === 'land') notes.push(`boss ${e.clean ? 'clean' : 'scrappy'} ${e.air?.toFixed(1)}s +${e.points} @${Math.round(me.distance)}`);
      }
      ev.push(...talons.step(me));
      for (const e of ev) if (e.type === 'over' || e.type === 'grab') notes.push(`${e.type}${e.type === 'over' ? ' +' + e.points : ''}@${Math.round(me.distance)}`);
      if (![me.x, me.y, me.z].every(Number.isFinite)) throw new Error('NaN');
    }
    out.push(`  ${grab ? 'grabs' : 'bridge'}: ${t.toFixed(1)}s falls ${falls} | ${notes.join(', ')}`);
  }
  console.log(`${track.id} (${pieces.map((x) => `${x.type}@${x.s}`).join(' ')})`);
  console.log(out.join('\n'));
}
