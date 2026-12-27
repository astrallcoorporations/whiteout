import { keep, recall } from './store';
import { dayNumber } from './tracks';
import type { AlpineResult } from './alpine/types';

/** Done in a race. */
type RaceKind = 'trick' | 'gold' | 'perfect' | 'knock' | 'cable' | 'bridge' | 'podium' | 'speed' | 'slingshot';
/** Done on the open mountain. */
type MountainKind = 'ride' | 'air' | 'freestyle' | 'medal' | 'endless';
/** Done anywhere. */
type AnyKind = 'runs' | 'event';
/** 'online' is no longer handed out (it needs somebody else to be on), but a day saved with it still loads. */
export type JobKind = RaceKind | MountainKind | AnyKind | 'online';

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
  /** The last day the game was opened. Tells a player who came back from one who never left. */
  seen?: number;
}

const RACE: [RaceKind, number, string][] = [
  ['trick', 8, 'Land 8 tricks in races'],
  ['gold', 80, 'Grab 80 gold in races'],
  ['perfect', 5, 'Land 5 perfect jumps in races'],
  ['knock', 3, 'Knock over 3 rivals'],
  ['cable', 2, 'Ride 2 cable cars'],
  ['bridge', 2, 'Cross 2 bridges'],
  ['podium', 2, 'Finish 2 races in the top 3'],
  ['speed', 1, 'Reach 260 km/h in a race'],
  ['slingshot', 3, 'Slingshot past 3 rivals'],
];

const MOUNTAIN: [MountainKind, number, string][] = [
  ['ride', 3, 'Ride 3 km on the mountain'],
  ['air', 1, 'Hang 1.5 s of air in one jump'],
  ['freestyle', 1, 'Score 3,000 in one Freestyle run'],
  ['medal', 1, 'Win a challenge medal'],
  ['endless', 1, 'Last 1 km in Endless'],
];

const ANY: [AnyKind, number, string][] = [
  ['runs', 3, 'Finish 3 runs or races'],
  ['event', 1, "Finish today's live event"],
];

/** Jobs a race can move along. */
export const countsInRaces = (j: Job): boolean => !MOUNTAIN.some(([kind]) => kind === j.kind);

/** One from each list, the same three for everybody, changing every day. */
export function jobsFor(day: number): Job[] {
  const pick = <K extends JobKind>(list: [K, number, string][], slot: number): Job => {
    // A proper mix of the bits, so one day does not look like the day before.
    let n = Math.imul(day * 3 + slot, 0x9e3779b1) >>> 0;
    n = Math.imul(n ^ (n >>> 16), 0x85ebca6b) >>> 0;
    n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35) >>> 0;
    n = (n ^ (n >>> 16)) >>> 0;
    const [kind, goal, text] = list[n % list.length]!;
    return { kind, goal, text, done: 0 };
  };
  return [pick(MOUNTAIN, 0), pick(RACE, 1), pick(ANY, 2)];
}

const fresh = (day: number, old?: DailyJobs): DailyJobs => ({
  day,
  jobs: jobsFor(day),
  streak: old && old.lastFull >= day - 1 ? old.streak : 0,
  lastFull: old?.lastFull ?? 0,
  stars: old?.stars ?? 0,
  seen: day,
});

/** "2/3", or "1.4/3 km" for distance. */
export const jobCount = (j: Job): string =>
  j.done >= j.goal ? 'Done' : j.kind === 'ride' ? `${(Math.floor(j.done * 10) / 10).toFixed(1)}/${j.goal} km` : `${Math.floor(j.done)}/${j.goal}`;

/** The streak as it stands now: a day with a job left open and it is gone. */
export const liveJobStreak = (s: DailyJobs, today = dayNumber()): number => (s.lastFull >= today - 1 ? s.streak : 0);

/** What a player who just finished a job hears about it. */
export interface JobNews {
  job: Job;
  /** All three are done now. */
  all: boolean;
  streak: number;
}

/** Three small jobs a day. Finish them all for a star and a longer streak. */
export class Jobs {
  state = fresh(dayNumber());
  /** Days since the last visit, as this one began. 0 on a first visit, or a second one the same day. */
  away = 0;

  constructor(private changed: (state: DailyJobs, news: JobNews | null) => void) {}

  async load(): Promise<void> {
    try {
      const raw = await recall('daily-jobs');
      const saved = raw ? (JSON.parse(raw) as DailyJobs) : null;
      const today = dayNumber();
      if (saved && Array.isArray(saved.jobs)) {
        this.away = Math.max(0, today - (saved.seen ?? saved.day));
        this.state = saved.day === today ? { ...saved, seen: today } : fresh(today, saved);
        if (this.away > 0) void keep('daily-jobs', JSON.stringify(this.state));
      }
    } catch {
      /* start fresh */
    }
    this.changed(this.state, null);
  }

  /** Midnight came with the game open: yesterday's jobs are over. True when they were. */
  roll(): boolean {
    const today = dayNumber();
    if (this.state.day === today) return false;
    this.state = fresh(today, this.state);
    this.save();
    return true;
  }

  add(kind: JobKind, by = 1): void {
    this.roll();
    const job = this.state.jobs.find((j) => j.kind === kind);
    if (!job || job.done >= job.goal || !(by > 0)) return;
    const jobs = this.state.jobs.map((j) => (j === job ? { ...j, done: Math.min(j.goal, j.done + by) } : j));
    this.state = { ...this.state, jobs };
    const now = jobs.find((j) => j.kind === kind)!;
    if (now.done < now.goal) return;
    const all = jobs.every((j) => j.done >= j.goal);
    if (all) this.state = { ...this.state, streak: liveJobStreak(this.state, this.state.day) + 1, lastFull: this.state.day, stars: this.state.stars + 1 };
    this.changed(this.state, { job: now, all, streak: this.state.streak });
    this.save();
  }

  /** A run on the open mountain is over. */
  mountain(r: AlpineResult): void {
    this.add('runs');
    this.add('ride', r.distance / 1000);
    if (r.biggestAir >= 1.5) this.add('air');
    if (r.mode === 'freestyle' && r.points >= 3000) this.add('freestyle');
    if (r.mode === 'challenge' && r.medal > 0) this.add('medal');
    if (r.mode === 'endless' && r.distance >= 1000) this.add('endless');
    this.save();
  }

  /** Counting gold one by one would hammer the storage, so progress is kept at the end of a run. */
  save(): void {
    this.changed(this.state, null);
    void keep('daily-jobs', JSON.stringify(this.state));
  }
}
