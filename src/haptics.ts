import type { HapticFeedbackStyle } from '@series-inc/rundot-game-sdk';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Mode } from './GameEvents';

type Kind = 'light' | 'medium' | 'heavy' | 'success' | 'error';

let last = 0;

/** A tap in the hand on phones. Close calls in quick succession are merged, so it never turns into a drone. */
export function buzz(mode: Mode, kind: Kind): void {
  const now = performance.now();
  if (mode !== 'phone' || now - last < 70) return;
  last = now;
  try {
    void RundotGameAPI.triggerHapticAsync(kind as HapticFeedbackStyle).catch(() => undefined);
  } catch {
    /* no vibration motor here */
  }
}
