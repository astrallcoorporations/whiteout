import { EMOTES, MAX_RACERS, MAX_SEATS, RACE_TRACKS, type RideState, type Seat, type ToClient, type ToServer } from './protocol';

const WAIT = 12_000; // ms for more people to turn up once two are ready
const WAIT_FULL = 4_000;
const WAIT_ALONE = 20_000; // then you race the computer's skiers instead
const LOAD = 5_000; // ms between "go" and the gate opening
const LAST_CALL = 35_000; // ms the rest have once somebody has finished
const LONGEST = 240_000;

const num = (v: unknown, most: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : 0);

/** What a race needs from the room it is held in. */
export interface Venue {
  send(id: string, message: ToClient): void;
  later(name: string, act: () => void, ms: number): void;
  cancel(name: string): void;
}

/**
 * Up to four people on one mountain. Everyone skis their own run; this keeps the clock and passes the news on.
 * Races are held inside the lounge, because a player can only ever be in one room at a time.
 */
export class Race {
  private seats = new Map<string, Seat>();
  private track = Math.floor(Math.random() * RACE_TRACKS);
  private goAt: number | null = null;
  private startAt = 0;
  private armedFor = 0;
  private racing = new Set<string>();
  private field: Seat[] = [];
  private times = new Map<string, number>();
  private spoke = new Map<string, number>();

  /** An open race takes anybody and starts itself. A party waits for somebody to press start. */
  constructor(readonly code: string, readonly open: boolean, private venue: Venue) {}

  get size(): number {
    return this.seats.size;
  }

  get full(): boolean {
    return this.seats.size >= MAX_RACERS;
  }

  /** Not even standing room. */
  get packed(): boolean {
    return this.seats.size >= MAX_SEATS;
  }

  get running(): boolean {
    return this.racing.size > 0;
  }

  enter(id: string, name: string) {
    this.seats.set(id, { id, name: name.slice(0, 16), look: 0, sled: false, sleigh: false, ready: false });
    this.tell();
    if (this.running) this.show(id);
  }

  /** Their line dropped and is up again. Everything that was said meanwhile, once more. */
  back(id: string) {
    if (!this.seats.has(id)) return;
    if (this.racing.has(id)) {
      if (!this.times.has(id)) this.venue.send(id, { type: 'start', track: this.track, at: this.startAt, racers: this.field });
      this.standings(id);
    } else if (this.running) this.show(id);
    this.venue.send(id, this.lobby());
  }

  leave(id: string) {
    this.seats.delete(id);
    if (this.racing.delete(id)) {
      this.broadcast({ type: 'gone', id });
      this.checkOver();
    }
    if (this.seats.size) this.arm();
    else for (const t of ['go', 'over']) this.venue.cancel(this.timer(t));
  }

  hear(id: string, m: ToServer) {
    const seat = this.seats.get(id);
    if (!seat) return;
    switch (m.type) {
      case 'ready':
        seat.look = Math.abs(Math.round(num(m.look, 999)));
        seat.sled = m.sled === true;
        seat.sleigh = m.sleigh === true;
        seat.ready = true;
        this.arm();
        break;
      case 'go':
        if (this.waiting().length > 1) this.start();
        break;
      case 'ride': {
        if (!this.racing.has(id)) break;
        const news: ToClient = { type: 'rider', id, state: this.clean(m.state) };
        for (const to of this.seats.keys()) if (to !== id) this.venue.send(to, news);
        break;
      }
      case 'hit':
        if (this.racing.has(id) && this.racing.has(String(m.to))) this.venue.send(String(m.to), { type: 'struck', side: m.side < 0 ? -1 : 1 });
        break;
      case 'emote': {
        const n = num(m.n, EMOTES.length - 1) | 0;
        if (Date.now() - (this.spoke.get(id) ?? 0) < 900 || n < 0) break;
        this.spoke.set(id, Date.now());
        this.broadcast({ type: 'shout', id, n });
        break;
      }
      case 'done':
        this.finish(id, num(m.time, 600));
        break;
    }
  }

  private timer(name: string) {
    return `${name}:${this.code}`;
  }

  private broadcast(message: ToClient) {
    for (const id of this.seats.keys()) this.venue.send(id, message);
  }

  private clean(s: RideState): RideState {
    const three = (v: unknown, most: number): [number, number, number] => {
      const a = Array.isArray(v) ? v : [];
      return [num(a[0], most), num(a[1], most), num(a[2], most)];
    };
    return {
      t: num(s?.t, 600),
      p: three(s?.p, 20_000),
      v: three(s?.v, 200),
      yaw: num(s?.yaw, 7),
      pitch: num(s?.pitch, 7),
      steer: num(s?.steer, 1),
      flags: num(s?.flags, 255) | 0,
      move: String(s?.move ?? '').slice(0, 24),
    };
  }

  /** Put the race in progress up for somebody who is only watching. */
  private show(id: string) {
    this.venue.send(id, { type: 'watch', track: this.track, at: this.startAt, racers: this.field });
    this.standings(id);
  }

  /** Who is home, and who has gone. */
  private standings(id: string) {
    for (const [who, time] of this.times) this.venue.send(id, { type: 'finished', id: who, time });
    for (const r of this.field) if (!this.racing.has(r.id) && !this.times.has(r.id)) this.venue.send(id, { type: 'gone', id: r.id });
  }

  private waiting(): Seat[] {
    return [...this.seats.values()].filter((s) => s.ready);
  }

  /** In an open race two people ready start the clock, and more bring it forward. */
  private arm() {
    const count = this.waiting().length;
    if (this.racing.size || count < 1 || !this.open) {
      this.goAt = null;
      this.armedFor = 0;
      this.venue.cancel(this.timer('go'));
    } else {
      const by = Date.now() + (count >= MAX_RACERS ? WAIT_FULL : count > 1 ? WAIT : WAIT_ALONE);
      // A second racer turning up always gets the full wait, so nobody is rushed off the line.
      if (this.goAt === null || by < this.goAt || (count > 1 && this.armedFor < 2)) {
        this.armedFor = count;
        this.goAt = by;
        this.venue.cancel(this.timer('go'));
        this.venue.later(this.timer('go'), () => this.start(), by - Date.now());
      }
    }
    this.tell();
  }

  private lobby(): ToClient {
    return { type: 'lobby', seats: [...this.seats.values()], track: this.track, goAt: this.goAt, racing: this.running };
  }

  private tell() {
    this.broadcast(this.lobby());
  }

  private start() {
    const racers = this.waiting().slice(0, MAX_RACERS);
    if (!racers.length || (!this.open && racers.length < 2) || this.racing.size) return;
    this.venue.cancel(this.timer('go'));
    this.armedFor = 0;
    this.goAt = null;
    this.times.clear();
    this.racing = new Set(racers.map((r) => r.id));
    this.field = racers.map((r) => ({ ...r }));
    for (const r of racers) r.ready = false;
    this.startAt = Date.now() + LOAD;
    for (const id of this.seats.keys()) {
      if (this.racing.has(id)) this.venue.send(id, { type: 'start', track: this.track, at: this.startAt, racers: this.field });
      else this.show(id);
    }
    this.venue.later(this.timer('over'), () => this.over(), LOAD + LONGEST);
  }

  private finish(id: string, said: number) {
    if (!this.racing.has(id) || this.times.has(id)) return;
    const took = (Date.now() - this.startAt) / 1000;
    if (took < 15) return;
    // Believe the racer, within what the network could explain.
    const time = Math.max(took - 2.5, Math.min(took, said));
    this.times.set(id, time);
    this.broadcast({ type: 'finished', id, time });
    if (this.times.size === 1) {
      this.venue.cancel(this.timer('over'));
      this.venue.later(this.timer('over'), () => this.over(), LAST_CALL);
    }
    this.checkOver();
  }

  private checkOver() {
    if ([...this.racing].every((id) => this.times.has(id))) this.over();
  }

  private over() {
    this.venue.cancel(this.timer('over'));
    this.racing.clear();
    this.track = (this.track + 1 + Math.floor(Math.random() * (RACE_TRACKS - 1))) % RACE_TRACKS;
    this.arm();
  }
}
