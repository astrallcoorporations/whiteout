// The community on this computer only, for trying things out: every tab is a different player. Never in a build.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { playerName } from './player';

interface Row {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  data: Record<string, unknown>;
  createdAt: number;
  likes: string[];
  uses: string[];
  reports: string[];
}

const KEY = 'dev-community';
// A tab keeps its name when it reloads, and no two share one.
const me = (window.name ||= `dev-${Math.random().toString(36).slice(2, 8)}`);
const all = async (): Promise<Row[]> => JSON.parse((await RundotGameAPI.deviceCache.getItem(KEY)) ?? '[]') as Row[];
const save = (rows: Row[]) => RundotGameAPI.deviceCache.setItem(KEY, JSON.stringify(rows));
const wait = () => new Promise((r) => setTimeout(r, 180));
const show = (r: Row) => ({ ...r, authorId: r.authorId, status: 'active', isPublic: true, contentType: 'map', likeCount: r.likes.length, useCount: r.uses.length, isLikedByMe: r.likes.includes(me) });

async function change(id: string, work: (r: Row) => void) {
  await wait();
  const rows = await all();
  const r = rows.find((x) => x.id === id);
  if (!r) throw new Error('Not found');
  work(r);
  await save(rows);
  return show(r);
}

export const stand = {
  async create(p: { title: string; data: Record<string, unknown> }) {
    await wait();
    const r: Row = { id: Math.random().toString(36).slice(2), authorId: me, authorName: playerName() ?? 'You', title: p.title, data: p.data, createdAt: Date.now(), likes: [], uses: [], reports: [] };
    await save([...(await all()), r]);
    return show(r);
  },
  update: (p: { id: string; title: string; data: Record<string, unknown> }) =>
    change(p.id, (r) => {
      if (r.authorId !== me) throw new Error('Not yours');
      Object.assign(r, { title: p.title, data: p.data });
    }),
  async delete(id: string) {
    await wait();
    await save((await all()).filter((r) => r.id !== id || r.authorId !== me));
  },
  async browse(p: { sortBy: string; limit: number; cursor?: string }) {
    await wait();
    const worth = (r: Row) => (p.sortBy === 'mostLiked' ? r.likes.length : p.sortBy === 'mostUsed' ? r.uses.length : r.createdAt);
    const rows = (await all()).sort((a, b) => worth(b) - worth(a));
    const from = Number(p.cursor ?? 0);
    return { entries: rows.slice(from, from + p.limit).map(show), nextCursor: from + p.limit < rows.length ? String(from + p.limit) : undefined };
  },
  async listMine() {
    await wait();
    return { entries: (await all()).filter((r) => r.authorId === me).map(show) };
  },
  async get(id: string) {
    await wait();
    const r = (await all()).find((x) => x.id === id);
    return r ? show(r) : null;
  },
  like: async (id: string) => ({ likeCount: (await change(id, (r) => void (r.likes.includes(me) || r.likes.push(me)))).likeCount }),
  unlike: async (id: string) => ({ likeCount: (await change(id, (r) => void (r.likes = r.likes.filter((x) => x !== me)))).likeCount }),
  recordUse: (id: string) => change(id, (r) => void (r.uses.includes(me) || r.uses.push(me))),
  report: (p: { id: string }) => change(p.id, (r) => void r.reports.push(me)),
  checkTextAsync: async (text: string) => ({ clean: !/\bbadword\b/i.test(text), profaneWords: [] }),
};
