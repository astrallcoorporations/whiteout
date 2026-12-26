import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { note } from './stats';

const KEY = 'talonfall:like-asked';
const AGAIN = 3 * 24 * 3600_000; // ms before somebody who said no is asked once more
const BEAT = 2200; // ms for the result to be enjoyed first
let asked = false;

/**
 * RUN's own Like prompt, after a run worth being proud of. Once a visit, never to somebody who has liked the game,
 * and not for days after a no. `still` says whether the result is still on screen when the moment comes.
 */
export async function askForLike(still: () => boolean): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    const last = Number(await RundotGameAPI.appStorage.getItem(KEY)) || 0;
    if (Date.now() - last < AGAIN) return;
    const { popups } = RundotGameAPI;
    if (!(await popups.canShowLikeDialog()).available || (await popups.getLikeState()).isLiked) return;
    await new Promise((r) => setTimeout(r, BEAT));
    if (!still()) {
      asked = false;
      return;
    }
    const answer = await popups.showLikeDialog();
    // RUN keeps it back for a moment after loading. The next good run may ask instead.
    if (!answer.shown) {
      asked = false;
      return;
    }
    note('like_prompt', { liked: answer.liked });
    await RundotGameAPI.appStorage.setItem(KEY, String(Date.now()));
  } catch (err) {
    console.warn('No like prompt', err);
  }
}
