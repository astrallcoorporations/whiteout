import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { dayNumber } from './tracks';

export type JobKind = 'trick' | 'gold' | 'perfect' | 'knock' | 'cable' | 'bridge' | 'podium' | 'speed' | 'online' | 'slingshot';

export interface Job {
  kind: JobKind;
  text: string;
  goal: number;
  done: number;
}

export interface DailyJobs {
  day: number;
  jobs: Job[];
  /** Days in a row with all three finished. */
  streak: number;
  lastFull: number;
  /** Stars earned here, on top of the ones from races. */
  stars: number;
}

const POOL: [JobKind, number, string][] = [
  ['trick', 8, 'Land 8 tricks'],
  ['gold', 80, 'Grab 80 gold'],
  ['perfect', 5, 'Land 5 perfect jumps'],
  ['knock', 3, 'Knock over 3 rivals'],
  ['cable', 2, 'Ride 2 cable cars'],
  ['bridge', 2, 'Cross 2 bridges'],
  ['podium', 2, 'Finish 2 races in the top 3'],
  ['speed', 1, 'Reach 260 km/h'],
  ['online', 1, 'Finish an online race'],
  ['slingshot', 3, 'Slingshot past 3 rivals'],
];

/** The same three for everybody, changing every day. */
function jobsFor(day: number): Job[] {
  const left = [...POOL];
  let n = day * 2654435761;
  return [0, 1, 2].map(() => {
    n = (Math.imul(n, 1103515245) + 12345) >>> 0;
    const [kind, goal, text] = left.splice((n >>> 8) % left.length, 1)[0]!;
    return { kind, goal, text, done: 0 };
  });
}

const fresh = (day: number, old?: DailyJobs): DailyJobs => ({
  day,
  jobs: jobsFor(day),
  streak: old && old.lastFull >= day - 1 ? old.streak : 0,
  lastFull: old?.lastFull ?? 0,
  stars: old?.stars ?? 0,
});

/** Three small jobs a day. Finish them all for a star and a longer streak. */
export class Jobs {
  state = fresh(dayNumber());

  constructor(private changed: (state: DailyJobs, finished: Job | null, all: boolean) => void) {}

  async load(): Promise<void> {
    try {
      const raw = await RundotGameAPI.appStorage.getItem('daily-jobs');
      const saved = raw ? (JSON.parse(raw) as DailyJobs) : null;
      const today = dayNumber();
      if (saved && Array.isArray(saved.jobs)) this.state = saved.day === today ? saved : fresh(today, saved);
    } catch {
      /* start fresh */
    }
    this.changed(this.state, null, false);
  }

  add(kind: JobKind, by = 1): void {
    const job = this.state.jobs.find((j) => j.kind === kind);
    if (!job || job.done >= job.goal) return;
    const jobs = this.state.jobs.map((j) => (j === job ? { ...j, done: Math.min(j.goal, j.done + by) } : j));
    this.state = { ...this.state, jobs };
    const now = jobs.find((j) => j.kind === kind)!;
    if (now.done < now.goal) return;
    const all = jobs.every((j) => j.done >= j.goal);
    if (all) this.state = { ...this.state, streak: this.state.streak + 1, lastFull: this.state.day, stars: this.state.stars + 1 };
    this.changed(this.state, now, all);
    this.save();
  }

  /** Counting gold one by one would hammer the storage, so progress is kept at the end of a run. */
  save(): void {
    this.changed(this.state, null, false);
    RundotGameAPI.appStorage.setItem('daily-jobs', JSON.stringify(this.state)).catch(() => undefined);
  }
}
