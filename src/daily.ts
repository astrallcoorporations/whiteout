import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { TODAY, dayNumber } from './tracks';

/** The daily challenge: finish today's track to keep the streak going. */
export interface DailyState {
  /** Days in a row with the daily track finished, counting the last day it was. */
  streak: number;
  /** The longest run of days so far. */
  longest: number;
  /** The last day the daily track was finished. */
  last: number;
}

const KEY = 'daily-challenge';

/** The day number today's track was built for. */
export const todayDay = (): number => Number(TODAY.id.slice('daily-'.length));

/** The streak as it stands now: one missed day and it is gone. */
export const liveStreak = (s: DailyState, today = dayNumber()): number => (s.last >= today - 1 ? s.streak : 0);

export class Daily {
  state: DailyState = { streak: 0, longest: 0, last: -1 };

  constructor(private changed: (state: DailyState) => void) {}

  async load(): Promise<void> {
    let raw: string | null = null;
    try {
      raw = await RundotGameAPI.appStorage.getItem(KEY);
    } catch {
      /* not saved anywhere yet */
    }
    try {
      const saved = raw ? (JSON.parse(raw) as Partial<DailyState>) : null;
      if (saved && Number.isFinite(saved.streak) && Number.isFinite(saved.last)) {
        this.state = { streak: saved.streak!, longest: Math.max(saved.longest ?? 0, saved.streak!), last: saved.last! };
      }
    } catch {
      /* start fresh */
    }
    this.changed(this.state);
  }

  /** Today's track reached the line. True when that added a day to the streak. */
  finished(day = todayDay()): boolean {
    if (this.state.last >= day) return false;
    const streak = this.state.last === day - 1 ? this.state.streak + 1 : 1;
    this.state = { streak, longest: Math.max(this.state.longest, streak), last: day };
    this.changed(this.state);
    const text = JSON.stringify(this.state);
    RundotGameAPI.appStorage.setItem(KEY, text).catch(() => undefined);
    return true;
  }
}
