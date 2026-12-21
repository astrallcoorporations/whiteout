import { swingOut, trackCenter } from '../terrain';
import type { Track } from '../tracks';

export const W = 150;
const H = 330;
const PAD = 18;
const SWING = 62; // metres either side that fill the width

/** Where a share of the course sits on the map, start at the top. */
export function mapPoint(track: Track, share: number): [number, number] {
  const s = share * track.length;
  const x = W / 2 + Math.max(-1, Math.min(1, trackCenter(s, track) / Math.max(SWING, swingOut(track)))) * (W / 2 - PAD);
  return [x, PAD + share * (H - PAD * 2)];
}

/** The course from above in the corner, with every racer on it and the avalanche eating it from behind. */
export function MiniMap({ track, colors }: { track: Track; colors: string[] }) {
  const path = `M${Array.from({ length: 81 }, (_, i) => mapPoint(track, i / 80).map((v) => v.toFixed(1)).join(' ')).join('L')}`;
  const [endX, endY] = mapPoint(track, 1);
  return (
    <div className="minimap">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
        <path className="edge" d={path} />
        <path className="run" d={path} />
        <path className="snow" d={path} pathLength={100} data-hud="snow" />
        <path className="flag" d={`M${endX - 12} ${endY}h24`} />
      </svg>
      {/* Drawn last to first, so you are always on top. */}
      {colors.map((color, i) => (
        <b key={color} data-hud={`dot${i}`} style={{ background: color }} />
      )).reverse()}
      <span data-hud="left" />
    </div>
  );
}

const BACK = 170; // metres behind you still on the map
const AHEAD = 650;

/** A point of the endless run, on a map that travels with you. */
export function wayPoint(s: number, distance: number): [number, number] {
  const x = W / 2 + Math.max(-1, Math.min(1, (trackCenter(s) - trackCenter(distance)) / 75)) * (W / 2 - PAD);
  return [x, PAD + Math.max(0, Math.min(1, (s - distance + BACK) / (BACK + AHEAD))) * (H - PAD * 2)];
}

/** The stretch of the endless run around you, from `from` (or as far back as the map goes) to `to`. */
export function wayPath(distance: number, from = -Infinity, to = Infinity): string {
  const start = Math.max(0, distance - BACK, from);
  const end = Math.min(distance + AHEAD, to);
  if (end - start < 5) return '';
  const steps = Math.ceil((end - start) / 12);
  return `M${Array.from({ length: steps + 1 }, (_, i) => wayPoint(start + ((end - start) * i) / steps, distance).map((v) => v.toFixed(1)).join(' ')).join('L')}`;
}

/** No finish to draw, so the map scrolls: the hill ahead unrolls as you cover it. */
export function EndlessMap({ colors }: { colors: string[] }) {
  return (
    <div className="minimap endless">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
        <path className="edge" data-hud="wayEdge" />
        <path className="run" data-hud="wayRun" />
        <path className="snow" data-hud="waySnow" />
      </svg>
      {colors
        .map((color, i) => <b key={color} data-hud={`dot${i}`} style={{ background: color }} />)
        .reverse()}
      <span data-hud="left" />
    </div>
  );
}
