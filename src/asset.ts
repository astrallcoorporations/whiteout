import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/** A big file of the game's own: from beside the game first, from RUN's CDN if it is not there. */
export async function fetchBig(name: string): Promise<Blob> {
  if (!import.meta.env.DEV) {
    try {
      const res = await fetch(`./pack/${name.replace('.stow', '.bin')}`);
      // A host with a catch-all page answers everything with HTML.
      if (res.ok && !res.headers.get('content-type')?.includes('text/html')) return await res.blob();
    } catch {
      /* ask the CDN instead */
    }
  }
  return RundotGameAPI.cdn.fetchAsset(name);
}
