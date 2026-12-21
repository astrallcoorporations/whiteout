import { SkiPhysics, type SkiInput } from './SkiPhysics';
import { bendSpeed, bendsNear, CHUNK_LEN, crevasseNear, featuresNear, gatesOf, nextRamp, obstaclesIn, onBridge, lineX, sectionAt, trackCenter, type Obstacle } from './terrain';

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Drives CPU racers and automated playtests: hits ramps and gates, dodges, jumps, levels out to land. */
export function drive(p: SkiPhysics, lane = 0): SkiInput {
  const s = p.distance;
  const look = Math.max(18, p.speed * 0.8);
  const ramp = nextRamp(s);
  const gate = featuresNear(s)
    .flatMap(gatesOf)
    .find((g) => g.s > s + 2 && g.s < s + 45);

  let target = lineX(s + look * 0.7) + lane;
  let reach = look * 0.7;
  if (gate) {
    target = gate.x + lane * 0.4;
    reach = Math.max(8, gate.s - s);
  } else if (ramp && ramp.lip - s < 120) target = ramp.x + lane;

  // At a bridge some take the high road and some take the plunge.
  const ways = sectionAt('routes', s, 60, 0);
  if (ways && Math.abs(lane) > 3) target = trackCenter(s + reach) + Math.sign(lane);

  let jump = false;
  const chunk = Math.floor(s / CHUNK_LEN);
  const ahead: Obstacle[] = [...SkiPhysics.hazards];
  for (let c = chunk; c <= chunk + 2; c++) ahead.push(...obstaclesIn(c));
  let nearest = Infinity;
  for (const o of ahead) {
    const d = -o.z - s;
    if (d < 0.5 || d > look * 1.8) continue;
    if (o.type === 'log') {
      if (Math.abs(o.x - p.x) < o.r + 1 && d < p.speed * 0.3 + 1) jump = true;
      continue;
    }
    // Too late to steer around a rock: hop it.
    if (o.type === 'rock' && Math.abs(o.x - p.x) < o.r + 0.6 && d < p.speed * 0.28 + 1) jump = true;
    if (d > nearest) continue;
    const lineX = p.x + (target - p.x) * Math.min(1, d / reach);
    if (Math.abs(o.x - lineX) < o.r + 2.2) {
      nearest = d;
      target = o.x + (lineX >= o.x ? 1 : -1) * (o.r + 4);
    }
  }
  const gap = crevasseNear(s, p.speed * 0.06 + 1);
  if (gap && s < gap.start && (!onBridge(p.x, gap.start + 1, gap) || gap.broken)) jump = true;

  const ahead45 = bendsNear(s, 45);
  const bend = ahead45 !== null && p.speed > bendSpeed(ahead45) + 3;
  const want = Math.atan2(target - p.x, Math.min(reach, nearest));
  return {
    steer: clamp((want + p.yaw) * 3),
    pitch: p.grounded ? 0 : clamp(-p.landingError() * 3),
    jump: jump && p.grounded,
    brake: bend && p.grounded && !!bendsNear(s, 45),
  };
}
