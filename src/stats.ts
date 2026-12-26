import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/** What RUN's reports need to know: how far people get on their first visit, and where they were when they left. */
const began = Date.now();
const FIRST_RUN = ['loaded', 'menu', 'picked_run', 'riding', 'finished_run'] as const;
const passed = new Set<string>();
let screen = 'loading';

/** A step on the way to a first finished run. Counted once a session. */
export function reached(step: (typeof FIRST_RUN)[number]): void {
  if (passed.has(step)) return;
  passed.add(step);
  RundotGameAPI.analytics.trackFunnelStep(FIRST_RUN.indexOf(step) + 1, step, 'first_run', 1);
}

/** The screen in front of the player. */
export function nowOn(name: string): void {
  screen = name;
}

export function note(event: string, about: Record<string, string | number | boolean> = {}): void {
  RundotGameAPI.analytics.recordCustomEvent(event, about);
}

/** Leaving the tab or the app is the only end of a session that always gets through. */
export function watchForTheEnd(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    note('session_end', { screen, trigger: 'hidden', duration_seconds: Math.round((Date.now() - began) / 1000) });
  });
}
