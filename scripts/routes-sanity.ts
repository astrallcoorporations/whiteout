import { rimHeight, height, trackCenter, obstaclesIn, CHUNK_LEN, halfAt } from '../src/terrain';
import { routesOf, laneX, LANE } from '../src/shortcuts';
let bad = 0;
for (let s = 0; s < 15000; s += 1.25)
  for (let x = -84; x <= 84; x += 3) {
    const y = height(trackCenter(s) + x, -s);
    if (!Number.isFinite(y)) {
      bad++;
      if (bad < 5) console.log('NaN', s, x);
    }
  }
console.log('nan samples', bad);
// Obstacles on lanes
let hits = 0;
for (let act = 0; act < 10; act++)
  for (const r of routesOf(act)) {
    for (let c = Math.floor(r.s0 / CHUNK_LEN); c <= Math.floor(r.s1 / CHUNK_LEN); c++)
      for (const o of obstaclesIn(c)) {
        const s = -o.z;
        if (s < r.enter || s > r.exit) continue;
        if (Math.abs(o.x - laneX(r, s)) < LANE + o.r) {
          hits++;
          console.log('on lane', r.id, r.kind, o.type, s.toFixed(0));
        }
      }
    // biggest step along the lane
    let worst = 0,
      at = 0;
    for (let s = r.s0; s < r.s1; s += 1) {
      const a = rimHeight(laneX(r, s), -s),
        b = rimHeight(laneX(r, s + 1), -(s + 1));
      const d = a - b; // drop per metre
      if (r.kind === 'cliff' && s > r.ledge - 2 && s < r.ledge + 6) continue;
      if (-d > worst) {
        worst = -d;
        at = s;
      }
    }
    console.log(r.id, r.kind, 'max uphill per m on lane', worst.toFixed(2), 'at', at);
  }
console.log('lane obstacle hits', hits);
