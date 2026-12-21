// Puts a recorded Hex file into the game.
// Usage: node scripts/hex-import.mjs path/to/talonfall-hex.json
// Writes the times to src/hex.json and each ghost to public/hex/<track>.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/hex-import.mjs talonfall-hex.json');
  process.exit(1);
}
const data = JSON.parse(readFileSync(file, 'utf8'));
const runs = data.runs ?? {};
const ghosts = [];
mkdirSync('public/hex', { recursive: true });
for (const [id, run] of Object.entries(runs)) {
  if (!/^[a-z0-9-]+$/.test(id) || !run || !Array.isArray(run.data)) continue;
  writeFileSync(`public/hex/${id}.json`, JSON.stringify(run));
  ghosts.push(id);
}
const times = Object.fromEntries(Object.entries(data.times ?? {}).filter(([, t]) => typeof t === 'number' && t > 0));
const out = { by: data.by ?? 'Arsh', recorded: true, times, daily: typeof data.daily === 'number' ? data.daily : null, ghosts };
writeFileSync('src/hex.json', `${JSON.stringify(out, null, 2)}\n`);
console.log(`Hex times for ${Object.keys(times).length} races, ${ghosts.length} ghosts${out.daily ? `, daily ${out.daily}` : ''}.`);
