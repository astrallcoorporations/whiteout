import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Ride } from './models';

/** Seconds between samples. Playback blends between them. */
const STEP = 0.1;
const FIELDS = 4;
const LIMIT = 2400; // four minutes, far past any race

/** A finished run: x, y, z, yaw for every sample, as small whole numbers so it stores compactly. */
export interface GhostRun {
  id: string;
  time: number;
  ride: Ride;
  data: number[];
}

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
}

/** Writes down where the rider is, ten times a second of race time. */
export class GhostRecorder {
  private data: number[] = [];

  reset() {
    this.data = [];
  }

  sample(time: number, p: { x: number; y: number; z: number; yaw: number }) {
    if (time < (this.data.length / FIELDS) * STEP || this.data.length >= LIMIT * FIELDS) return;
    this.data.push(Math.round(p.x * 20), Math.round(p.y * 20), Math.round(p.z * 20), Math.round(p.yaw * 100));
  }

  finish(id: string, time: number, ride: Ride): GhostRun {
    return { id, time, ride, data: this.data.slice() };
  }
}

/** Where a recorded run was at `time`, or null once it has finished. */
export function ghostAt(run: GhostRun, time: number): GhostPose | null {
  const at = time / STEP;
  const i = Math.floor(at);
  const last = run.data.length / FIELDS - 1;
  if (i < 0 || i >= last) return null;
  const k = at - i;
  const read = (f: number) => {
    const a = run.data[i * FIELDS + f]!;
    return a + (run.data[(i + 1) * FIELDS + f]! - a) * k;
  };
  const move = (f: number) => (run.data[(i + 1) * FIELDS + f]! - run.data[i * FIELDS + f]!) / 20 / STEP;
  const flat = Math.hypot(move(0), move(2));
  return {
    x: read(0) / 20,
    y: read(1) / 20,
    z: read(2) / 20,
    yaw: read(3) / 100,
    pitch: Math.atan2(move(1), Math.max(1, flat)),
    speed: flat,
  };
}

/** Today's race shares one slot, so old days do not pile up. The courses were reshaped in v2, so older ghosts would ride through cliffs. */
const keyOf = (id: string) => `ghost-v2-${id.startsWith('daily-') ? 'daily' : id}`;

export async function loadGhost(id: string): Promise<GhostRun | null> {
  try {
    const raw = await RundotGameAPI.appStorage.getItem(keyOf(id));
    const run = raw ? (JSON.parse(raw) as GhostRun) : null;
    return run && run.id === id && Array.isArray(run.data) && run.data.length >= FIELDS * 10 ? run : null;
  } catch {
    return null;
  }
}

export async function saveGhost(run: GhostRun): Promise<void> {
  try {
    await RundotGameAPI.appStorage.setItem(keyOf(run.id), JSON.stringify(run));
  } catch {
    /* storage is unavailable outside RUN */
  }
}
