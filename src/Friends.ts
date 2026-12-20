import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Friend, LoungeProtocol } from './rooms/lounge-protocol';

export interface FriendList {
  code: string;
  friends: Friend[];
  asks: { id: string; name: string }[];
  /** The last thing the lounge had to say, such as "Request sent". */
  note: string;
}

export interface Ping {
  kind: 'online' | 'invite' | 'seek' | 'ask' | 'friends';
  name: string;
  /** The race to join, when there is one. */
  room: string;
}

interface Handlers {
  list: (list: FriendList) => void;
  ping: (ping: Ping) => void;
}

const WORDS: Record<Ping['kind'], string> = {
  online: 'is online',
  invite: 'wants to race you',
  seek: 'is looking for a race',
  ask: 'wants to be friends',
  friends: 'is now your friend',
};

export const pingText = (p: Ping): string => `${p.name} ${WORDS[p.kind]}`;

type Room = Awaited<ReturnType<typeof RundotGameAPI.realtime.joinOrCreateRoom<LoungeProtocol>>>;

/** Your friends, and everyone else who has the game open. Connected for as long as you do. */
export class Friends {
  private room: Room | null = null;
  private list: FriendList = { code: '', friends: [], asks: [], note: '' };
  private gone = false;
  private tries = 0;
  private waiting: ((ok: boolean) => void)[] = [];
  /** Whoever is following a race hears everything that is not about friends. */
  onRace: ((m: LoungeProtocol) => void) | null = null;
  onLost: (() => void) | null = null;

  constructor(private on: Handlers) {}

  async connect(): Promise<void> {
    try {
      const room = await RundotGameAPI.realtime.joinOrCreateRoom<LoungeProtocol>('lounge');
      if (this.gone) return room.leave();
      this.room = room;
      this.tries = 0;
      this.settle(true);
      const hear = (m: LoungeProtocol) => this.hear(m);
      room.on({
        onMessage: hear,
        onPrivateMessage: hear,
        onEnded: () => {
          this.room = null;
          this.onLost?.();
          this.again();
        },
      });
    } catch (err) {
      console.warn('Friends unavailable', err);
      this.show({ note: 'Friends are unavailable right now' });
      this.settle(false);
      this.again();
    }
  }

  private settle(ok: boolean) {
    for (const tell of this.waiting.splice(0)) tell(ok);
  }

  /** True once connected, false if that is not going to happen. */
  ready(): Promise<boolean> {
    if (this.room) return Promise.resolve(true);
    const answer = new Promise<boolean>((r) => this.waiting.push(r));
    if (this.tries > 4) {
      this.tries = 0;
      void this.connect();
    }
    return answer;
  }

  get id(): string {
    return this.room?.playerId ?? '';
  }

  /** The server's clock, so everybody's race starts together. */
  get now(): number {
    return this.room?.getServerTime?.() ?? Date.now();
  }

  send(m: LoungeProtocol) {
    this.room?.send(m);
  }

  private again() {
    if (this.gone || ++this.tries > 4) return;
    setTimeout(() => {
      if (!this.gone && !this.room) void this.connect();
    }, 4000 * this.tries);
  }

  private show(change: Partial<FriendList>) {
    this.list = { ...this.list, ...change };
    this.on.list(this.list);
  }

  private hear(m: LoungeProtocol) {
    if (m.type === 'me') this.show({ code: m.code, friends: m.friends, asks: m.asks });
    else if (m.type === 'said') this.show({ note: m.text });
    else if (m.type === 'ping') {
      const ping: Ping = { kind: m.kind, name: m.name, room: m.room };
      this.on.ping(ping);
      // The game is open but out of sight: let the phone say it instead.
      if (document.hidden && m.kind !== 'seek') {
        RundotGameAPI.notifications
          .submitMessageAsync({ channels: ['local'], title: 'Whiteout', body: pingText(ping), delaySeconds: 1, notificationId: `friend-${m.kind}`, payload: m.room ? { room: m.room } : {} })
          .catch(() => undefined);
      }
    } else this.onRace?.(m);
  }

  add(code: string) {
    this.room?.send({ type: 'add', code });
  }

  /** Ask somebody you have just raced. */
  meet(id: string) {
    this.room?.send({ type: 'meet', id });
  }

  accept(id: string) {
    this.room?.send({ type: 'accept', id });
  }

  drop(id: string) {
    this.room?.send({ type: 'drop', id });
  }

  invite(id: string, room: string) {
    this.room?.send({ type: 'invite', id, room });
  }

  seek(room: string) {
    this.room?.send({ type: 'seek', room });
  }

  busy(busy: boolean) {
    this.room?.send({ type: 'busy', busy });
  }

  dispose() {
    this.gone = true;
    this.room?.leave();
  }
}
