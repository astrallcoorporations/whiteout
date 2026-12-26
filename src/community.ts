import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { cleanTitle, packMap, readMap, type CustomMap } from './alpine/custom';

/** A map somebody has posted for everybody. */
export interface Posted {
  id: string;
  map: CustomMap;
  by: string;
  /** Made by us, and shipped with the game. */
  ours?: boolean;
  likes: number;
  plays: number;
  liked: boolean;
  /** Taken out of sight until somebody at RUN has looked at it. Only its maker ever sees this. */
  held: boolean;
}

export type Sort = 'recent' | 'mostLiked' | 'mostUsed';
export type Reason = 'inappropriate' | 'spam' | 'harassment' | 'other';

const TYPE = 'map';
const PAGE = 24;
type Ugc = Pick<typeof RundotGameAPI.ugc, 'create' | 'update' | 'delete' | 'browse' | 'listMine' | 'get' | 'like' | 'unlike' | 'recordUse' | 'report' | 'checkTextAsync'>;
type Entry = Awaited<ReturnType<Ugc['browse']>>['entries'][number];

/** RUN's community, or while developing a stand-in on this computer: RUN's own refuses to keep anything. */
async function ugc(): Promise<Ugc> {
  if (import.meta.env.DEV && RundotGameAPI.isMock()) return (await import('./community.dev')).stand as unknown as Ugc;
  return RundotGameAPI.ugc;
}

function read(e: Entry): Posted | null {
  const map = readMap(e.data);
  // Nobody has ridden it clean, so it was not posted by this game.
  if (!map?.time) return null;
  return {
    id: e.id,
    map: { ...map, name: cleanTitle(e.title ?? '').trim() || 'Untitled' },
    by: e.authorName?.slice(0, 24) || 'A former player',
    likes: Math.max(0, e.likeCount ?? 0),
    plays: Math.max(0, e.useCount ?? 0),
    liked: e.isLikedByMe === true,
    held: e.status === 'quarantined',
  };
}

const readAll = (list: Entry[]) => list.map(read).filter((p): p is Posted => p !== null);

export async function browseMaps(sortBy: Sort, cursor?: string): Promise<{ maps: Posted[]; next?: string }> {
  const { entries, nextCursor } = await (await ugc()).browse({ contentType: TYPE, sortBy, limit: PAGE, cursor });
  return { maps: readAll(entries), next: nextCursor };
}

export async function myMaps(): Promise<Posted[]> {
  const { entries } = await (await ugc()).listMine({ contentType: TYPE });
  return readAll(entries);
}

export async function findMap(id: string): Promise<Posted | null> {
  const e = await (await ugc()).get(id);
  return e ? read(e as Entry) : null;
}

/** Why a map was turned away, in words for its maker. */
export class Refused extends Error {}

/** Post a map, or put a new version of it in place of the old one. Hands back its id. */
export async function postMap(map: CustomMap, id?: string): Promise<string> {
  const packed = packMap(map);
  const api = await ugc();
  try {
    if (!(await api.checkTextAsync(packed.name)).clean) throw new Refused('That name will not do. Pick another one');
  } catch (err) {
    if (err instanceof Refused) throw err;
    // The check itself is down. RUN looks at every title again when it arrives.
  }
  // The name travels as the title, which is what gets checked. Not twice.
  const { name: title, ...data } = packed;
  try {
    const params = { title, data: data as unknown as Record<string, unknown> };
    const e = id ? await api.update({ id, ...params }) : await api.create({ contentType: TYPE, isPublic: true, ...params });
    return e.id;
  } catch (err) {
    const why = String((err as Error)?.message ?? err).toLowerCase();
    if (why.includes('rate')) throw new Refused('Too many maps at once. Wait a minute and post again');
    if (why.includes('moderation') || why.includes('profan')) throw new Refused('That name was turned down. Pick another one');
    if (why.includes('limit') || why.includes('max')) throw new Refused('You have posted as many maps as you can. Delete one first');
    console.warn('Map not posted', err);
    throw new Refused('Could not reach the community. Your map is saved here. Try again in a moment');
  }
}

export const deleteMap = async (id: string): Promise<void> => void (await (await ugc()).delete(id));
export const likeMap = async (id: string, on: boolean): Promise<number | null> => {
  const api = await ugc();
  const r = (await (on ? api.like(id) : api.unlike(id))) as { likeCount?: number } | undefined;
  return typeof r?.likeCount === 'number' ? r.likeCount : null;
};
export const playedMap = async (id: string): Promise<void> => void (await (await ugc()).recordUse(id));
export const reportMap = async (id: string, reason: Reason): Promise<void> => void (await (await ugc()).report({ id, reason }));
