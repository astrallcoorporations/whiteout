// Times every hidden lane against the main line. Run: npx esbuild scripts/routes-race.ts --bundle --platform=node --outfile=node_modules/.tmp/rr.cjs && node node_modules/.tmp/rr.cjs
import { SkiPhysics, type SkiInput } from '../src/SkiPhysics';
import { drive } from '../src/bot';
import { risen, peakNear, PEAK_RUN, trackCenter } from '../src/terrain';
import { routesOf, laneX, onLane, type Shortcut } from '../src/shortcuts';
import { RouteRun } from '../src/RouteRun';
const DT = 1 / 120;
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

function laneDriver(p: SkiPhysics): SkiInput {
  const s = p.distance;
  const d = drive(p);
  const look = Math.max(18, p.speed * 0.8);
  let r: Shortcut | undefined;
  for (const k of [Math.floor(s / 1450)]) r = routesOf(k).find((x) => s > x.s0 - 80 && s < x.exit);
  if (!r) return d;
  let target = laneX(r, s + look * 0.7);
  if (r.kind === 'kicker' && s < r.lip) target = laneX(r, r.lip);
  const want = Math.atan2(target - p.x, look * 0.7);
  return {
    steer: clamp((want + p.yaw) * 3),
    pitch: p.grounded ? 0 : clamp(-p.landingError() * 3),
    jump: false,
  };
}

function ride(driver: (p: SkiPhysics) => SkiInput, from: number, to: number, startSpeed: number) {
  risen.clear();
  const me = new SkiPhysics();
  me.daring = true;
  me.reset(from, 0, startSpeed);
  let t = 0;
  let lane = 0;
  let crash = '';
  let top = 0;
  let taken = '';
  const routes = new RouteRun();
  while (me.distance < to && t < 40) {
    const peak = peakNear(me.distance, 190);
    if (peak && me.distance < peak.s - PEAK_RUN) risen.set(peak.s, 1);
    const before = me.distance;
    for (const e of me.step(DT, driver(me))) if (e.type === 'crash') crash = e.reason;
    if (onLane(me.x, me.distance)) lane += me.distance - before;
    // The same reward the game pays: a surge out of every lane ridden clean.
    for (const e of routes.step(me)) {
      if (e.type === 'taken') {
        me.surge(6 + 2 * Math.min(3, e.streak));
        taken = 'TAKEN';
      } else if (e.type === 'bounce') taken = 'BOUNCED';
    }
    top = Math.max(top, me.speed);
    if (me.dead) break;
    t += DT;
  }
  return { t, lane, crash, speed: me.speed, top, taken };
}

for (let act = 0; act < 10; act++) {
  for (const r of routesOf(act)) {
    const from = r.s0 - 60;
    const to = r.s1 + 40;
    for (const v of [30, 42]) {
      const main = ride((p) => drive(p), from, to, v);
      const alt = ride(laneDriver, from, to, v);
      console.log(
        `${r.id.padEnd(4)} ${r.kind.padEnd(8)} v0=${v}  main ${main.t.toFixed(2)}s ${main.crash || 'ok'} out ${main.speed.toFixed(0)}  |  lane ${alt.t.toFixed(2)}s ${alt.crash || 'ok'} out ${alt.speed.toFixed(0)} ${alt.taken || 'not counted'}  gain ${(main.t - alt.t).toFixed(2)}s`,
      );
    }
  }
}
