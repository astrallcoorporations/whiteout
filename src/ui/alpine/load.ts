import type { AlpineApi } from '../../alpine/types';

/** Fetch the open mountain in its own chunk and put it in its place. */
export async function loadAlpine(container: HTMLDivElement): Promise<AlpineApi> {
  const { AlpineGame } = await import('../../alpine/AlpineGame');
  return new AlpineGame(container);
}
