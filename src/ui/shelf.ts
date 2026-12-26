import { useSyncExternalStore } from 'react';
import { packMap, readMap, type CustomMap } from '../alpine/custom';
import { OUR_MAPS } from '../alpine/maps';
import { Refused, browseMaps, deleteMap, findMap, likeMap, myMaps, playedMap, postMap, reportMap, type Posted, type Reason, type Sort } from '../community';
import { keep, recall } from '../store';

/** A map on this player's own shelf, posted or not. */
export interface Draft {
  id: string;
  map: CustomMap;
  /** What it is called in the community, once it is there. */
  posted?: string;
  at: number;
}

export type View = Sort | 'mine';
const KEY = 'my-maps';
export const MAX_DRAFTS = 24;

/** Everybody's maps and your own: what is on screen, what is saved, and what is on its way. */
class Shelf {
  drafts: Draft[] = [];
  view: View = 'recent';
  found: Posted[] = [];
  own: Posted[] = [];
  next: string | undefined;
  /** Whether the list on screen is still coming, or never did. */
  busy = false;
  failed = false;
  /** The map picked out, by its id: a posted one, one of ours, or a draft. */
  chosen = '';
  /** The draft on the bench. */
  current = '';
  posting = false;
  note = '';
  private asked = false;
  private read = false;
  /** Reported from here, and out of sight at once. */
  private hidden = new Set<string>();
  private turn = 0;
  private timer = 0;
  private version = 0;
  private subs = new Set<() => void>();

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  look = () => this.version;
  private tell() {
    this.version++;
    this.subs.forEach((f) => f());
  }

  /** The page has been opened. */
  open() {
    if (!this.asked) {
      this.asked = true;
      void this.recall();
      void this.refreshOwn();
    }
    if (this.view !== 'mine') void this.browse();
  }

  // --- Yours ---

  private async recall() {
    try {
      const raw = JSON.parse((await recall(KEY)) ?? '[]') as unknown;
      const saved = (Array.isArray(raw) ? raw : []).flatMap((d: Partial<Draft>): Draft[] => {
        const map = readMap(d?.map);
        return map && typeof d.id === 'string' ? [{ id: d.id, map, ...(typeof d.posted === 'string' ? { posted: d.posted } : {}), at: Number(d.at) || 0 }] : [];
      });
      // Anything made while this was loading is newer than what was saved.
      this.drafts = [...this.drafts, ...saved.filter((s) => !this.drafts.some((d) => d.id === s.id))];
      this.read = true;
      this.tell();
    } catch (err) {
      console.warn('Your maps did not load', err);
      this.asked = false;
    }
  }

  private save(soon = false) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (!this.read) {
        // Never write over a shelf that has not been seen.
        if (!this.asked) this.asked = (void this.recall(), true);
        return this.save(true);
      }
      void keep(KEY, JSON.stringify(this.drafts.map((d) => ({ ...d, map: packMap(d.map) })))).then((ok) => {
        this.note = ok ? '' : 'Not saved yet. Still trying';
        if (!ok) this.save(true);
        this.tell();
      });
    }, soon ? 1200 : 0);
  }

  get draft(): Draft | undefined {
    return this.drafts.find((d) => d.id === this.current);
  }

  /** Whether what players see is what is on the shelf. */
  upToDate(d: Draft): boolean {
    const live = this.own.find((p) => p.id === d.posted);
    const face = (m: CustomMap) => JSON.stringify({ ...packMap(m), time: 0 });
    return !!live && face(live.map) === face(d.map);
  }
  /** Put a map on the bench: a new one, or one from the shelf. */
  bench(map: CustomMap, id = `m${Date.now().toString(36)}`): Draft {
    this.current = this.chosen = id;
    this.view = 'mine';
    const had = this.drafts.find((d) => d.id === id);
    if (!had) {
      this.drafts = [{ id, map, at: Date.now() }, ...this.drafts].slice(0, MAX_DRAFTS);
      this.save(true);
    }
    this.tell();
    return this.draft!;
  }

  /** The maker has changed it. */
  edited(map: CustomMap) {
    const d = this.draft;
    if (!d) return;
    const now = structuredClone(map);
    if (JSON.stringify(now) === JSON.stringify(d.map)) return;
    d.map = now;
    d.at = Date.now();
    this.save(true);
    this.tell();
  }

  /** Ridden clean by its maker, so now it can go out. */
  ridden(time: number) {
    const d = this.draft;
    if (!d) return;
    d.map = { ...d.map, time: d.map.time ? Math.min(d.map.time, time) : time };
    this.save();
    this.tell();
  }

  async post(id = this.current): Promise<boolean> {
    const d = this.drafts.find((x) => x.id === id);
    if (!d?.map.time || this.posting) return false;
    this.posting = true;
    this.note = '';
    this.tell();
    try {
      d.posted = await postMap(d.map, d.posted);
      this.view = 'mine';
      this.chosen = d.id;
      this.save();
      void this.refreshOwn();
      return true;
    } catch (err) {
      this.note = err instanceof Refused ? err.message : 'Could not post it. Try again in a moment';
      return false;
    } finally {
      this.posting = false;
      this.tell();
    }
  }

  async discard(id: string) {
    const d = this.drafts.find((x) => x.id === id);
    if (!d) return;
    try {
      if (d.posted) await deleteMap(d.posted);
    } catch (err) {
      console.warn('Map not deleted', err);
      this.note = 'Could not take it out of the community. Try again in a moment';
      return this.tell();
    }
    this.found = this.found.filter((p) => p.id !== d.posted);
    this.drafts = this.drafts.filter((x) => x !== d);
    this.chosen = this.drafts[0]?.id ?? '';
    this.save();
    this.tell();
  }

  private async refreshOwn() {
    try {
      this.own = await myMaps();
      // Posted from another device: bring it back to the shelf.
      for (const p of this.own) if (!this.drafts.some((d) => d.posted === p.id) && this.read) this.drafts.push({ id: p.id, map: p.map, posted: p.id, at: 0 });
      this.tell();
    } catch (err) {
      console.warn('Your posted maps did not load', err);
    }
  }

  // --- Everybody's ---

  show(view: View) {
    this.view = view;
    this.note = '';
    this.chosen = view === 'mine' ? (this.drafts[0]?.id ?? '') : '';
    if (view === 'mine') void this.refreshOwn();
    else {
      this.found = [];
      void this.browse();
    }
    this.tell();
  }

  async browse(more = false) {
    const { view } = this;
    if (view === 'mine' || (more && !this.next)) return;
    const turn = ++this.turn;
    this.busy = true;
    this.failed = false;
    this.tell();
    try {
      const { maps, next } = await browseMaps(view, more ? this.next : undefined);
      if (turn !== this.turn) return;
      const fresh = maps.filter((m) => !this.hidden.has(m.id));
      this.found = more ? [...this.found, ...fresh.filter((m) => !this.found.some((f) => f.id === m.id))] : fresh;
      this.next = next;
    } catch (err) {
      if (turn !== this.turn) return;
      console.warn('Maps did not load', err);
      this.failed = true;
    }
    this.busy = false;
    this.tell();
  }

  /** The list on screen. Ours come last, so there is always something to ride. */
  get list(): Posted[] {
    return [...this.found, ...OUR_MAPS];
  }

  pick(id: string) {
    this.chosen = id;
    this.note = '';
    this.tell();
  }

  /** Opened from somebody's link. */
  async visit(id: string): Promise<boolean> {
    const p = await findMap(id).catch(() => null);
    if (!p) return false;
    this.view = 'recent';
    this.found = [p, ...this.found.filter((x) => x.id !== id)];
    this.chosen = id;
    this.tell();
    return true;
  }

  private swap(id: string, part: Partial<Posted>) {
    this.found = this.found.map((p) => (p.id === id ? { ...p, ...part } : p));
    this.tell();
  }

  /** Shown at once, and put back if it did not take. */
  async like(p: Posted) {
    if (p.ours) return;
    const now = this.found.find((x) => x.id === p.id) ?? p;
    const on = !now.liked;
    this.swap(p.id, { liked: on, likes: Math.max(0, now.likes + (on ? 1 : -1)) });
    try {
      const likes = await likeMap(p.id, on);
      if (likes !== null) this.swap(p.id, { likes });
    } catch (err) {
      console.warn('Like did not take', err);
      this.swap(p.id, { liked: now.liked, likes: now.likes });
    }
  }

  played(p: Posted) {
    if (!p.ours) void playedMap(p.id).catch(() => undefined);
  }

  async report(p: Posted, reason: Reason) {
    try {
      await reportMap(p.id, reason);
      this.hidden.add(p.id);
      this.found = this.found.filter((x) => x.id !== p.id);
      this.chosen = '';
      this.note = 'Reported. Thank you';
    } catch {
      this.note = 'The report did not go through. Try again in a moment';
    }
    this.tell();
  }
}

export const shelf = new Shelf();

export function useShelf(): Shelf {
  useSyncExternalStore(shelf.subscribe, shelf.look);
  return shelf;
}
