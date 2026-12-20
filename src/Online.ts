import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { TRACKS } from './tracks';
import { FLAG, type Protocol, type RideState, type Seat } from './rooms/protocol';
import { SKI_MOVES, SLED_MOVES, type Move } from './tricks';
import { groundUnder, height } from './terrain';
import type { Rival } from './Rival';
import type { SkiPhysics } from './SkiPhysics';

/** What the lobby screen shows. */
export interface Lobby {
  status: 'joining' | 'waiting' | 'racing' | 'error';
  code: string;
  you: string;
  seats: Seat[];
  track: string;
  /** Local time the race starts by itself, or null while it waits for people. */
  goAt: number | null;
  /** A friends' room: somebody has to press start. */
  hold: boolean;
  message: string;
}

export interface OnlineStart {
  track: string;
  racers: Seat[]; // everyone but you
}

interface Handlers {
  lobby: (lobby: Lobby | null) => void;
  start: (start: OnlineStart) => void;
  struck: (side: number) => void;
}

type Room = Awaited<ReturnType<typeof RundotGameAPI.realtime.joinOrCreateRoom<Protocol>>>;

const RATE = 1 / 15; // seconds between reports
const MOVES = new Map<string, Move>([...Object.values(SKI_MOVES), ...Object.values(SLED_MOVES)].flat().map((m) => [m.name, m]));

const why = (err: unknown): string => {
  const text = err instanceof Error ? err.message : String(err);
  if (/full/i.test(text)) return 'That race is full';
  if (/lock/i.test(text)) return 'That race has already started';
  if (/not.?found|invalid|code/i.test(text)) return 'No race with that code';
  return 'Could not connect. Try again';
};

/** A live race against other people: one room, its lobby, and everyone's latest position. */
export class Online {
  private room: Room | null = null;
  private lobby: Lobby = { status: 'joining', code: '', you: '', seats: [], track: '', goAt: null, hold: false, message: '' };
  private startAt = 0;
  private sent = 0;
  private gone = false;
  private latest = new Map<string, RideState>();
  private times = new Map<string, number>();
  private left = new Set<string>();
  /** Ids of the other racers, in rival order. */
  ids: string[] = [];
  racing = false;

  /** Nobody else turned up, so the usual three are racing. */
  get alone(): boolean {
    return this.racing && this.ids.length === 0;
  }

  /** The room's code while it can still be joined. */
  get code(): string {
    return this.lobby.status === 'waiting' ? this.lobby.code : '';
  }

  constructor(private look: { look: number; sled: boolean }, private on: Handlers) {}

  /** `how` is 'quick' for anyone, 'friends' for a new room, or the code of a room to join. */
  async join(how: string): Promise<void> {
    this.lobby.hold = how === 'friends';
    this.show({});
    try {
      const { realtime } = RundotGameAPI;
      const room =
        how === 'quick'
          ? await realtime.joinOrCreateRoom<Protocol>('race', { criteria: { kind: 'open' } })
          : how === 'friends'
            ? await realtime.createRoom<Protocol>('race', { createOptions: { isPrivate: true } })
            : await realtime.joinRoomByCode<Protocol>(how.trim().toUpperCase());
      if (this.gone) return room.leave();
      this.room = room;
      room.on({
        onMessage: (m) => this.hear(m),
        onPrivateMessage: (m) => this.hear(m),
        onEnded: () => this.fail('The race was closed'),
      });
      this.show({ status: 'waiting', code: room.roomCode, you: room.playerId });
      this.ready();
    } catch (err) {
      console.warn('Online race unavailable', err);
      this.fail(why(err));
    }
  }

  private fail(message: string) {
    if (this.gone) return;
    this.racing = false;
    this.show({ status: 'error', message });
  }

  private show(change: Partial<Lobby>) {
    this.lobby = { ...this.lobby, ...change };
    if (!this.gone) this.on.lobby(this.lobby);
  }

  /** At the gate, or back at it after a race. */
  ready() {
    this.racing = false;
    this.room?.send({ type: 'ready', name: '', ...this.look, hold: this.lobby.hold });
    this.show({ status: 'waiting' });
  }

  go() {
    this.room?.send({ type: 'go' });
  }

  async invite(): Promise<void> {
    const { code } = this.lobby;
    if (!code) return;
    await RundotGameAPI.social
      .shareLinkAsync({ shareParams: { room: code }, metadata: { title: 'Race me down the mountain', description: 'Whiteout: ski, sledge, and outrun the avalanche' }, slug: 'race-me' })
      .catch((err: unknown) => console.warn('Could not share', err));
  }

  leave() {
    this.gone = true;
    this.racing = false;
    this.room?.leave();
    this.room = null;
    this.on.lobby(null);
  }

  private hear(m: Protocol) {
    const me = this.room?.playerId ?? this.lobby.you;
    switch (m.type) {
      case 'lobby': {
        const ahead = this.room?.getServerTime?.() ?? Date.now();
        this.show({ seats: m.seats, track: TRACKS[m.track]?.name ?? '', goAt: m.goAt === null ? null : Date.now() + m.goAt - ahead });
        break;
      }
      case 'start': {
        if (!m.racers.some((r) => r.id === me)) break;
        const others = m.racers.filter((r) => r.id !== me).slice(0, 3);
        this.ids = others.map((r) => r.id);
        this.latest.clear();
        this.times.clear();
        this.left.clear();
        this.startAt = m.at;
        this.sent = 0;
        this.racing = true;
        this.show({ status: 'racing', goAt: null });
        this.on.start({ track: TRACKS[m.track % TRACKS.length]!.id, racers: others });
        break;
      }
      case 'rider':
        if (m.id !== me && (this.latest.get(m.id)?.t ?? -1) < m.state.t) this.latest.set(m.id, m.state);
        break;
      case 'struck':
        if (this.racing) this.on.struck(m.side);
        break;
      case 'finished':
        this.times.set(m.id, m.time);
        break;
      case 'gone':
        this.left.add(m.id);
        break;
    }
  }

  /** Seconds since the gate opened, by the server's clock. Below zero before it does. */
  get clock(): number {
    return ((this.room?.getServerTime?.() ?? Date.now()) - this.startAt) / 1000;
  }

  timeOf(i: number): number | null {
    return this.times.get(this.ids[i] ?? '') ?? null;
  }

  hasLeft(i: number): boolean {
    return this.left.has(this.ids[i] ?? '');
  }

  /** Tell the others where you are. */
  report(dt: number, me: SkiPhysics, steer: number) {
    this.sent -= dt;
    if (this.sent > 0 || !this.racing) return;
    this.sent = RATE;
    const cm = (v: number) => Math.round(v * 100) / 100;
    const flags =
      (me.grounded ? FLAG.grounded : 0) | (me.tuck ? FLAG.tuck : 0) | (me.braking ? FLAG.braking : 0) | (me.dead ? FLAG.dead : 0) | (me.cable ? FLAG.cable : 0) | (me.turn.spin > 0 || me.turn.roll > 0 ? FLAG.left : 0);
    this.room?.send({
      type: 'ride',
      state: { t: cm(this.clock), p: [cm(me.x), cm(me.y), cm(me.z)], v: [cm(me.vx), cm(me.vy), cm(me.vz)], yaw: cm(me.yaw), pitch: cm(me.pitch), steer: cm(steer), flags, move: me.move?.name ?? '' },
    });
  }

  hit(i: number, side: number) {
    const to = this.ids[i];
    if (to) this.room?.send({ type: 'hit', to, side });
  }

  done(time: number) {
    this.room?.send({ type: 'done', time });
  }

  /**
   * Put a rival where their player is by now: carried on from the last report at the speed it gave, and eased
   * toward it, so a late message never makes anybody jump. Returns whether they are down.
   */
  place(i: number, r: Rival, dt: number): boolean {
    const s = this.latest.get(this.ids[i] ?? '');
    const p = r.skier;
    if (!s) return false;
    const late = Math.max(0, Math.min(0.6, this.clock - s.t));
    const on = (s.flags & (FLAG.grounded | FLAG.cable)) !== 0;
    const x = s.p[0] + s.v[0] * late;
    const z = s.p[2] + s.v[2] * late;
    let y = s.p[1] + s.v[1] * late - (on ? 0 : 10 * late * late);
    if (s.flags & FLAG.grounded) y = groundUnder(x, z, y + 1, height);
    else if (!(s.flags & FLAG.cable)) y = Math.max(y, height(x, z));
    const far = Math.hypot(x - p.x, z - p.z) > 18;
    const k = far ? 1 : 1 - Math.exp(-dt * 11);
    p.x += far ? 0 : s.v[0] * dt;
    p.y += far ? 0 : s.v[1] * dt;
    p.z += far ? 0 : s.v[2] * dt;
    p.x += (x - p.x) * k;
    p.y += (y - p.y) * k;
    p.z += (z - p.z) * k;
    [p.vx, p.vy, p.vz] = s.v;
    const turn = 1 - Math.exp(-dt * 14);
    p.yaw += (s.yaw - p.yaw) * turn;
    p.pitch += (s.pitch - p.pitch) * turn;
    r.steer += (s.steer - r.steer) * turn;
    p.grounded = on;
    p.tuck = (s.flags & FLAG.tuck) !== 0;
    p.braking = (s.flags & FLAG.braking) !== 0;
    p.follow(MOVES.get(s.move) ?? null, (s.flags & FLAG.left) !== 0, dt);
    return (s.flags & FLAG.dead) !== 0;
  }
}
