import { GameRoom, type GameMessage, type Player } from '@series-inc/rundot-game-sdk/mp-server';
import { MAX_RACERS, RACE_TRACKS, type Protocol, type RideState, type Seat } from './protocol';

const WAIT = 12_000; // ms for more people to turn up once two are ready
const WAIT_FULL = 4_000;
const WAIT_ALONE = 20_000; // then you race the computer's skiers instead
const LOAD = 5_000; // ms between "go" and the gate opening
const LAST_CALL = 35_000; // ms the rest have once somebody has finished
const LONGEST = 240_000;

const num = (v: unknown, most: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : 0);

/** Up to four people on one mountain. Everyone skis their own run; the room keeps the clock and passes the news on. */
export default class Race extends GameRoom<Protocol> {
  private seats = new Map<string, Seat>();
  private track = Math.floor(Math.random() * RACE_TRACKS);
  /** Friends' rooms wait for somebody to press start. */
  private hold = false;
  private goAt: number | null = null;
  private startAt = 0;
  private armedFor = 0;
  private racing = new Set<string>();
  private times = new Map<string, number>();

  onPlayerJoin(player: Player) {
    if (this.seats.size >= MAX_RACERS && !this.seats.has(player.id)) this.reject({ reason: 'Race is full' });
    this.seats.set(player.id, { id: player.id, name: String(player.username || 'Skier').slice(0, 16), look: 0, sled: false, ready: false });
    this.tell();
  }

  onPlayerLeave(player: Player) {
    this.seats.delete(player.id);
    if (this.racing.delete(player.id)) {
      this.broadcast({ type: 'gone', id: player.id });
      this.checkOver();
    }
    this.arm();
  }

  onGameMessage(message: GameMessage<Protocol>) {
    const { sender, payload } = message;
    const seat = this.seats.get(sender.id);
    if (!seat) return;
    switch (payload.type) {
      case 'ready':
        seat.look = Math.abs(Math.round(num(payload.look, 50)));
        seat.sled = payload.sled === true;
        seat.ready = true;
        if (payload.hold === true && this.seats.size === 1) this.hold = true;
        this.arm();
        break;
      case 'go':
        if (this.waiting().length > 1) this.start();
        break;
      case 'ride':
        if (this.racing.has(sender.id)) this.broadcast({ type: 'rider', id: sender.id, state: this.clean(payload.state) });
        break;
      case 'hit':
        if (this.racing.has(sender.id) && this.racing.has(String(payload.to))) this.sendTo(String(payload.to), { type: 'struck', side: payload.side < 0 ? -1 : 1 });
        break;
      case 'done':
        this.finish(sender.id, num(payload.time, 600));
        break;
    }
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

  private waiting(): Seat[] {
    return [...this.seats.values()].filter((s) => s.ready);
  }

  /** Two people ready start the clock. More bring it forward. */
  private arm() {
    const count = this.waiting().length;
    if (this.racing.size || count < 1 || this.hold) {
      this.goAt = null;
      this.clock.clear('go');
    } else {
      const by = Date.now() + (count >= MAX_RACERS ? WAIT_FULL : count > 1 ? WAIT : WAIT_ALONE);
      // A second racer turning up always gets the full wait, so nobody is rushed off the line.
      if (this.goAt === null || by < this.goAt || (count > 1 && this.armedFor < 2)) {
        this.armedFor = count;
        this.goAt = by;
        this.clock.clear('go');
        this.clock.setTimeout('go', () => this.start(), by - Date.now());
      }
    }
    this.tell();
  }

  private tell() {
    this.broadcast({ type: 'lobby', seats: [...this.seats.values()], track: this.track, goAt: this.goAt, racing: this.racing.size > 0 });
  }

  private start() {
    const racers = this.waiting();
    if (!racers.length || (this.hold && racers.length < 2) || this.racing.size) return;
    this.armedFor = 0;
    this.clock.clear('go');
    this.goAt = null;
    this.lock();
    this.times.clear();
    this.racing = new Set(racers.map((r) => r.id));
    for (const r of racers) r.ready = false;
    this.startAt = Date.now() + LOAD;
    this.broadcast({ type: 'start', track: this.track, at: this.startAt, racers });
    this.clock.setTimeout('over', () => this.over(), LOAD + LONGEST);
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
      this.clock.clear('over');
      this.clock.setTimeout('over', () => this.over(), LAST_CALL);
    }
    this.checkOver();
  }

  private checkOver() {
    if ([...this.racing].every((id) => this.times.has(id))) this.over();
  }

  private over() {
    this.clock.clear('over');
    this.racing.clear();
    this.track = (this.track + 1 + Math.floor(Math.random() * (RACE_TRACKS - 1))) % RACE_TRACKS;
    this.unlock();
    this.arm();
  }
}
