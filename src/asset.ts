import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/** Files the page itself sent for before any of this code had arrived. See `packInBuild` in vite.config.ts. */
const early = (window as { __packs?: Record<string, Promise<Blob | null> | undefined> }).__packs ?? {};

/** A big file of the game's own: from beside the game first, from RUN's CDN if it is not there. */
export async function fetchBig(name: string): Promise<Blob> {
  if (!import.meta.env.DEV) {
    const file = name.replace('.stow', '.bin');
    const sent = early[file];
    delete early[file];
    const here = await sent;
    if (here) return here;
    try {
      const res = await fetch(`./pack/${file}`);
      // A host with a catch-all page answers everything with HTML.
      if (res.ok && !res.headers.get('content-type')?.includes('text/html')) return await res.blob();
    } catch {
      /* ask the CDN instead */
    }
  }
  return RundotGameAPI.cdn.fetchAsset(name);
}
