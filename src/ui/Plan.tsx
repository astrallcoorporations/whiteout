import { gatesOf, type CustomMap } from '../alpine/custom';

const W = 320;
const H = 120;
const PAD = 16;

/**
 * A map drawn from above and laid on its side, the start at the left and the finish at the right.
 * Made from the numbers, so a stranger's map can never put a picture of anything else on your screen.
 */
export function Plan({ map }: { map: CustomMap }) {
  const gates = gatesOf(map);
  const spots = [map.start, ...gates, ...map.pieces];
  const zs = spots.map((p) => p.z);
  const xs = spots.map((p) => p.x);
  const top = Math.max(...zs);
  const left = Math.min(...xs);
  const long = Math.max(60, top - Math.min(...zs));
  const wide = Math.max(40, Math.max(...xs) - left);
  const k = Math.min((W - PAD * 2) / long, (H - PAD * 2) / wide);
  const ox = (W - long * k) / 2;
  const oy = (H - wide * k) / 2;
  const at = (p: { x: number; z: number }) => [ox + (top - p.z) * k, oy + (p.x - left) * k] as const;
  const way = [map.start, ...gates].map(at);
  // Round every corner through the middle of each stretch, the way it is skied.
  let d = `M${way[0]!.map((v) => v.toFixed(1)).join(' ')}`;
  for (let i = 1; i < way.length; i++) {
    const [x, y] = way[i]!;
    const n = way[i + 1];
    d += n ? `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + n[0]) / 2).toFixed(1)} ${((y + n[1]) / 2).toFixed(1)}` : `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  const end = way[way.length - 1]!;
  return (
    <svg className="plan" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {map.pieces.map((p, i) => {
        const [x, y] = at(p);
        // Turned with the page: down the hill is to the right.
        const turn = `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((-p.yaw * 180) / Math.PI).toFixed(0)})`;
        switch (p.kind) {
          case 'jump':
            return <path key={i} className="snow" transform={turn} d={`M${-5 * p.size} -3V3L${3 * p.size} ${2 + 2 * p.size}V${-2 - 2 * p.size}Z`} />;
          case 'roller':
            return <path key={i} className="line" transform={turn} d="M-6 -4V4M-1.500 -4V4M3 -4V4" />;
          case 'pipe':
            return <path key={i} className="line" transform={turn} d={`M${-48 * p.size * k} -4H${48 * p.size * k}M${-48 * p.size * k} 4H${48 * p.size * k}`} />;
          case 'mound':
          case 'bowl':
            return <circle key={i} className={p.kind === 'mound' ? 'snow' : 'line'} cx={x} cy={y} r={Math.max(2.5, 26 * p.size * k)} />;
          case 'fir':
          case 'grove':
            return <path key={i} className="tree" d={`M${x} ${y - 5}L${x + 3.4} ${y + 3}H${x - 3.4}Z`} />;
          case 'cabin':
            return <path key={i} className="tree" d={`M${x - 3.4} ${y - 3}H${x + 3.4}V${y + 3}H${x - 3.4}Z`} />;
          default:
            return null;
        }
      })}
      <path className="way" d={d} />
      {gates.slice(0, -1).map((g, i) => {
        const [x, y] = at(g);
        return <circle key={`g${i}`} className="gate" cx={x} cy={y} r="2.600" />;
      })}
      <circle className="from" cx={way[0]![0]} cy={way[0]![1]} r="4" />
      {gates.length > 0 && <path className="to" d={`M${end[0]} ${end[1]}V${end[1] - 13}L${end[0] + 9} ${end[1] - 9.5}L${end[0]} ${end[1] - 6}`} />}
    </svg>
  );
}
