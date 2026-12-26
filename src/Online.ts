import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { TRACKS } from './tracks';
import { EMOTES, FLAG, type RideState, type Seat } from './rooms/protocol';
import type { LoungeProtocol } from './rooms/lounge-protocol';
import type { Friends } from './Friends';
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
  /** A link straight into this room, and the same as a picture to scan. */
  link: string;
  qr: string;
  /** The line dropped, and is being picked up again. */
  shaky: boolean;
  /** The last thing each person said, by id. */
  said: Record<string, string>;
}

export interface OnlineStart {
  track: string;
  racers: Seat[]; // everyone but you
  /** You are only here to watch. */
  watching: boolean;
}

interface Handlers {
  lobby: (lobby: Lobby | null) => void;
  start: (start: OnlineStart) => void;
  struck: (side: number) => void;
  /** Somebody reached the line or gave up. */
  news: () => void;
  /** Trouble with the connection, or the end of it. */
  line: (title: string, detail: string) => void;
  /** A racer, or you as -1, has something to say. */
  shout: (i: number, text: string) => void;
}

const SHARE = { title: 'Race me down the mountain', description: 'Talonfall: ski, sledge, and outrun the avalanche' };
const RATE = 1 / 15; // seconds between reports
const MOVES = new Map<string, Move>([...Object.values(SKI_MOVES), ...Object.values(SLED_MOVES)].flat().map((m) => [m.name, m]));

/** A live race against other people: one room, its lobby, and everyone's latest position. */
export class Online {
  private lobby: Lobby = { status: 'joining', code: '', you: '', seats: [], track: '', goAt: null, hold: false, message: '', link: '', qr: '', shaky: false, said: {} };
  private startAt = 0;
  private sent = 0;
  private gone = false;
  private latest = new Map<string, RideState>();
  private times = new Map<string, number>();
  private left = new Set<string>();
  /** Your own finishing time, kept in case the line was down when it was sent. */
  private mine: number | null = null;
  /** Ids of the other racers, in rival order. */
  ids: string[] = [];
  racing = false;
  watching = false;

  /** Nobody else turned up, so the usual three are racing. */
  get alone(): boolean {
    return this.racing && this.ids.length === 0;
  }

  /** The room's code while it can still be joined. */
  get code(): string {
    return this.lobby.status === 'waiting' ? this.lobby.code : '';
  }

  /** The connection is gone for good, or the room is. */
  get broken(): boolean {
    return this.lobby.status === 'error';
  }

  /** The room you are or were in, whatever state it is in. */
  get room(): string {
    return this.lobby.code;
  }

  constructor(private link: Friends, private look: { look: number; sled: boolean; sleigh: boolean }, private on: Handlers) {}

  /** `how` is 'quick' for anyone, 'friends' for a new party, or the code of a room to join. */
  async join(how: string): Promise<void> {
    this.lobby.hold = how !== 'quick';
    this.show({});
    const ok = await this.link.ready();
    if (this.gone) return;
    if (!ok) return this.fail('Online is not available here');
    this.link.onRace = (m) => this.hear(m);
    this.link.onLost = () => this.fail('Connection lost');
    this.link.onBlip = (down) => this.blip(down);
    this.link.send({ type: 'enter', how });
  }

  private blip(down: boolean) {
    this.show({ shaky: down });
    this.on.line(down ? 'Reconnecting' : 'Back online', '');
    if (down) return;
    this.link.send({ type: 'back' });
    if (!this.racing) this.link.send({ type: 'ready', ...this.look });
    else if (this.mine !== null) this.link.send({ type: 'done', time: this.mine });
  }

  private fail(message: string) {
    if (this.gone || this.broken) return;
    if (this.racing) this.on.line(message, this.watching ? '' : 'Finish this one on your own');
    this.racing = false;
    this.show({ status: 'error', message });
  }

  private show(change: Partial<Lobby>) {
    this.lobby = { ...this.lobby, ...change };
    if (!this.gone) this.on.lobby(this.lobby);
  }

  /** At the gate, or back at it after a race. */
  ready() {
    this.racing = this.watching = false;
    this.link.send({ type: 'ready', ...this.look });
    this.show({ status: 'waiting' });
  }

  private async makeLink(code: string) {
    try {
      const { shareUrl, qrCode } = await RundotGameAPI.social.createQRCodeAsync({ shareParams: { room: code }, metadata: SHARE, qrOptions: { size: 264, margin: 2 } });
      this.show({ link: shareUrl, qr: qrCode });
    } catch (err) {
      console.warn('No share link', err);
    }
  }

  go() {
    this.link.send({ type: 'go' });
  }

  async invite(): Promise<void> {
    const { code } = this.lobby;
    if (!code) return;
    await RundotGameAPI.social
      .shareLinkAsync({ shareParams: { room: code }, metadata: SHARE, slug: 'race-me' })
      .catch((err: unknown) => console.warn('Could not share', err));
  }

  leave() {
    this.gone = true;
    this.racing = false;
    this.link.onRace = this.link.onLost = this.link.onBlip = null;
    this.link.send({ type: 'exit' });
    this.on.lobby(null);
  }

  private hear(m: LoungeProtocol) {
    const me = this.link.id;
    switch (m.type) {
      case 'entered':
        this.show({ status: 'waiting', code: m.code, you: me, hold: !m.open });
        this.ready();
        void this.makeLink(m.code);
        break;
      case 'refused':
        this.fail(m.text);
        break;
      case 'lobby': {
        const ahead = this.link.now;
        // The race you were watching is over.
        if (this.watching && !m.racing) this.ready();
        this.show({ seats: m.seats, track: TRACKS[m.track]?.name ?? '', goAt: m.goAt === null ? null : Date.now() + m.goAt - ahead });
        break;
      }
      case 'shout': {
        const i = m.id === me ? -1 : this.ids.indexOf(m.id);
        if (m.id === me || i >= 0 || !this.racing) this.on.shout(i, EMOTES[m.n] ?? '');
        if (!this.racing) this.show({ said: { ...this.lobby.said, [m.id]: EMOTES[m.n] ?? '' } });
        break;
      }
      case 'watch':
      case 'start': {
        // Told again after the line dropped.
        if (this.racing && m.at === this.startAt) break;
        this.watching = m.type === 'watch';
        this.mine = null;
        const others = m.racers.filter((r) => r.id !== me).slice(0, 3);
        this.ids = others.map((r) => r.id);
        this.latest.clear();
        this.times.clear();
        this.left.clear();
        this.startAt = m.at;
        this.sent = 0;
        this.racing = true;
        this.show({ status: 'racing', goAt: null });
        this.on.start({ track: TRACKS[m.track % TRACKS.length]!.id, racers: others, watching: this.watching });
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
        this.on.news();
        break;
      case 'gone':
        this.left.add(m.id);
        this.on.news();
        break;
    }
  }

  /** Seconds since the gate opened, by the server's clock. Below zero before it does. */
  get clock(): number {
    return (this.link.now - this.startAt) / 1000;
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
    if (this.sent > 0 || !this.racing || this.watching) return;
    this.sent = RATE;
    const cm = (v: number) => Math.round(v * 100) / 100;
    const flags =
      (me.grounded ? FLAG.grounded : 0) | (me.tuck ? FLAG.tuck : 0) | (me.braking ? FLAG.braking : 0) | (me.dead ? FLAG.dead : 0) | (me.cable ? FLAG.cable : 0) | (me.hoverLeft > 0 ? FLAG.wings : 0) | (me.chute ? FLAG.chute : 0) | (me.turn.spin > 0 || me.turn.roll > 0 ? FLAG.left : 0);
    this.link.send({
      type: 'ride',
      state: { t: cm(this.clock), p: [cm(me.x), cm(me.y), cm(me.z)], v: [cm(me.vx), cm(me.vy), cm(me.vz)], yaw: cm(me.yaw), pitch: cm(me.pitch), steer: cm(steer), flags, move: me.move?.name ?? '' },
    });
  }

  emote(n: number) {
    this.link.send({ type: 'emote', n });
  }

  /** Finished, and others are still out there: stay and watch them in. */
  stay(): OnlineStart['racers'] {
    this.watching = true;
    return this.ids.map((id) => this.lobby.seats.find((s) => s.id === id)).filter((s): s is Seat => s !== undefined);
  }

  hit(i: number, side: number) {
    const to = this.ids[i];
    if (to) this.link.send({ type: 'hit', to, side });
  }

  done(time: number) {
    this.mine = time;
    this.link.send({ type: 'done', time });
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
    p.chute = (s.flags & FLAG.chute) !== 0;
    p.hoverLeft = s.flags & FLAG.wings ? 1 : 0;
    p.follow(MOVES.get(s.move) ?? null, (s.flags & FLAG.left) !== 0, dt);
    return (s.flags & FLAG.dead) !== 0;
  }
}
