import { GameRoom, type GameMessage, type Player } from '@series-inc/rundot-game-sdk/mp-server';
import type { LoungeProtocol } from './lounge-protocol';
import { Race, type Venue } from './Race';

/** One player's card, kept in the game's database. */
interface Card {
  name: string;
  code: string;
  friends: string[];
  asks: string[];
}

interface Here {
  name: string;
  busy: boolean;
  connected: boolean;
  /** When their line dropped, or 0 while it is up. */
  lost: number;
}

const MOST = 60; // friends, and waiting requests
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // nothing that looks like something else
const QUIET = 90_000; // ms before the same news about the same person is worth repeating

const PATIENCE = 12_000; // ms somebody whose line dropped keeps their place in a race

const cardKey = (id: string) => `friend:card:${id}`;
const codeKey = (code: string) => `friend:code:${code}`;

/** Where everyone with the game open can be found: friends, invites, and every race being run. */
export default class Lounge extends GameRoom<LoungeProtocol> {
  private here = new Map<string, Here>();
  private said = new Map<string, number>();
  private races = new Map<string, Race>();
  /** Which race each player is in. */
  private at = new Map<string, Race>();
  /** Each player's latest move in or out of a race, so an older one still waiting on the database knows to give up. */
  private moves = new Map<string, number>();
  private moved = 0;
  private venue: Venue = {
    send: (id, message) => {
      if (this.isOn(id)) this.sendTo(id, message);
    },
    later: (name, act, ms) => this.clock.setTimeout(name, act, ms),
    cancel: (name) => this.clock.clear(name),
  };

  onCreate() {
    this.clock.setInterval('roll', () => this.roll(), 4000);
  }

  async onPlayerJoin(player: Player) {
    const name = String(player.username || 'Skier').slice(0, 20);
    this.here.set(player.id, { name, busy: false, connected: true, lost: 0 });
    try {
      const card = await this.open(player.id, name);
      await this.show(player.id);
      if (this.fresh(`online:${player.id}`, QUIET)) for (const f of card.friends) this.reach(f, 'online', name, '', `${name} is online`);
      await this.refreshFriends(player.id);
    } catch (err) {
      this.log.warn('card unavailable', { err: String(err) });
      this.sendTo(player.id, { type: 'said', text: 'Friends are unavailable right now' });
    }
  }

  onPlayerLeave(player: Player) {
    this.exit(player.id);
    this.moves.delete(player.id);
    this.here.delete(player.id);
    void this.refreshFriends(player.id);
  }

  /** People who dropped off keep their seat for a while. Their friends should still see them as gone. */
  private roll() {
    for (const [id, at] of this.here) {
      const on = this.players.get(id)?.connected ?? false;
      if (on !== at.connected) {
        at.connected = on;
        at.lost = on ? 0 : Date.now();
        void this.refreshFriends(id);
      }
      // A hiccup is over before anybody notices. Only someone who is really gone gives up their place.
      if (at.lost && Date.now() - at.lost > PATIENCE) {
        at.lost = 0;
        this.exit(id);
      }
    }
    const now = Date.now();
    for (const [key, when] of this.said) if (now - when > QUIET) this.said.delete(key);
  }

  async onGameMessage(message: GameMessage<LoungeProtocol>) {
    const { sender, payload } = message;
    const me = this.here.get(sender.id);
    if (!me) return;
    try {
      switch (payload.type) {
        case 'enter':
          await this.enter(sender.id, me.name, String(payload.how));
          break;
        case 'exit':
          this.exit(sender.id);
          break;
        case 'back': {
          const race = this.at.get(sender.id);
          if (race) race.back(sender.id);
          else this.sendTo(sender.id, { type: 'refused', text: 'You were gone too long' });
          break;
        }
        case 'ready':
        case 'go':
        case 'ride':
        case 'hit':
        case 'done':
        case 'emote':
          this.at.get(sender.id)?.hear(sender.id, payload);
          break;
        case 'add': {
          const found = await this.services.db.get(codeKey(String(payload.code).trim().toUpperCase().slice(0, 12)));
          const id = (found?.value as { id?: string } | undefined)?.id;
          if (!id) this.sendTo(sender.id, { type: 'said', text: 'Nobody has that code' });
          else await this.ask(sender.id, id);
          break;
        }
        case 'meet':
          await this.ask(sender.id, String(payload.id));
          break;
        case 'accept':
          await this.befriend(sender.id, String(payload.id));
          break;
        case 'drop':
          await this.part(sender.id, String(payload.id));
          break;
        case 'invite': {
          const to = String(payload.id);
          const card = await this.read(sender.id);
          if (card?.friends.includes(to) && this.fresh(`invite:${sender.id}:${to}`, 4000)) {
            this.reach(to, 'invite', me.name, String(payload.room).slice(0, 12), `${me.name} wants to race you`);
          }
          break;
        }
        case 'seek':
          if (!this.fresh(`seek:${sender.id}`, 15_000)) break;
          for (const [id, at] of this.here) {
            if (id !== sender.id && at.connected && !at.busy) this.sendTo(id, { type: 'ping', kind: 'seek', name: me.name, room: String(payload.room).slice(0, 12) });
          }
          break;
        case 'busy':
          if (me.busy === (payload.busy === true)) break;
          me.busy = payload.busy === true;
          await this.refreshFriends(sender.id);
          break;
      }
    } catch (err) {
      this.log.warn('lounge', { type: payload.type, err: String(err) });
      this.sendTo(sender.id, { type: 'said', text: 'That did not work. Try again' });
    }
  }

  // --- Races -----------------------------------------------------------------

  private async enter(id: string, name: string, how: string) {
    this.exit(id);
    const move = this.moves.get(id);
    // '@' and a friend's id: wherever they are.
    if (how.startsWith('@')) {
      const friend = how.slice(1);
      const card = await this.read(id);
      // They joined something else, left, or dropped off in the meantime.
      if (this.moves.get(id) !== move) return;
      const there = card?.friends.includes(friend) ? this.at.get(friend) : undefined;
      if (!there) return this.sendTo(id, { type: 'refused', text: 'They have left their race' });
      how = there.code;
    }
    const code = how.trim().toUpperCase();
    let race: Race | undefined;
    if (how === 'quick') race = [...this.races.values()].filter((r) => r.open && !r.full && !r.running).sort((a, b) => b.size - a.size)[0];
    else if (how !== 'friends') {
      race = this.races.get(code);
      const no = !race ? 'No race with that code' : race.packed || (race.full && !race.running) ? 'That race is full' : '';
      if (no) return this.sendTo(id, { type: 'refused', text: no });
    }
    race ??= new Race(this.newCode(), how === 'quick', this.venue);
    this.races.set(race.code, race);
    this.at.set(id, race);
    this.sendTo(id, { type: 'entered', code: race.code, open: race.open });
    race.enter(id, name);
  }

  private exit(id: string) {
    this.moves.set(id, ++this.moved);
    const race = this.at.get(id);
    if (!race) return;
    this.at.delete(id);
    race.leave(id);
    if (!race.size) this.races.delete(race.code);
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: 6 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      if (!this.races.has(code)) return code;
    }
  }

  // --- Cards -----------------------------------------------------------------

  private async read(id: string): Promise<Card | null> {
    return ((await this.services.db.get(cardKey(id)))?.value as Card | undefined) ?? null;
  }

  /** Change a card, starting over if somebody else changed it first. `null` from `change` leaves it alone. */
  private async edit(id: string, change: (c: Card) => Card | null): Promise<Card | null> {
    for (let i = 0; i < 4; i++) {
      const found = await this.services.db.get(cardKey(id));
      if (!found) return null;
      const now = found.value as Card;
      const next = change(now);
      if (!next) return now;
      if ((await this.services.db.set(cardKey(id), next, { ifVersion: found.version, playerId: id })).ok) return next;
    }
    throw new Error('busy');
  }

  /** Your card, made on the first visit along with a code nobody else has. */
  private async open(id: string, name: string): Promise<Card> {
    const found = await this.read(id);
    if (found) return found.name === name ? found : ((await this.edit(id, (c) => ({ ...c, name }))) ?? found);
    for (let i = 0; i < 6; i++) {
      const code = Array.from({ length: 6 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      const card: Card = { name, code, friends: [], asks: [] };
      const made = await this.services.db.batch([
        { type: 'set', key: codeKey(code), value: { id }, ifVersion: null, playerId: id },
        { type: 'set', key: cardKey(id), value: card, ifVersion: null, playerId: id },
      ]);
      if (made.ok) return card;
      const other = await this.read(id);
      if (other) return other;
    }
    throw new Error('no code');
  }

  private async ask(from: string, to: string): Promise<void> {
    const me = this.here.get(from)!;
    const say = (text: string) => this.sendTo(from, { type: 'said', text });
    if (from === to) return say('That is your own code');
    const mine = await this.read(from);
    if (mine?.friends.includes(to)) return say('You are already friends');
    // They asked first: that settles it.
    if (mine?.asks.includes(to)) return this.befriend(from, to);
    const card = await this.edit(to, (c) => (c.asks.includes(from) || c.asks.length >= MOST ? null : { ...c, asks: [...c.asks, from] }));
    if (!card) return say('Nobody has that code');
    say(`Request sent to ${card.name}`);
    if (this.fresh(`ask:${from}:${to}`, QUIET)) this.reach(to, 'ask', me.name, '', `${me.name} wants to be friends`);
    await this.show(to);
  }

  /** Only somebody who was asked can say yes. */
  private async befriend(a: string, b: string): Promise<void> {
    const join = (c: Card, id: string): Card => ({ ...c, asks: c.asks.filter((x) => x !== id), friends: [...new Set([...c.friends, id])] });
    const mine = await this.edit(a, (c) => (c.asks.includes(b) && c.friends.length < MOST ? join(c, b) : null));
    if (!mine?.friends.includes(b)) return;
    const theirs = await this.edit(b, (c) => join(c, a));
    this.reach(b, 'friends', mine.name, '', `You and ${mine.name} are friends now`);
    if (theirs) this.sendTo(a, { type: 'said', text: `You and ${theirs.name} are friends` });
    await Promise.all([this.show(a), this.show(b)]);
  }

  /** Turn down a request, or stop being friends. The other side is not told, only updated. */
  private async part(a: string, b: string) {
    const without = (id: string) => (c: Card) => ({ ...c, asks: c.asks.filter((x) => x !== id), friends: c.friends.filter((x) => x !== id) });
    await this.edit(a, without(b));
    await this.edit(b, without(a));
    await Promise.all([this.show(a), this.show(b)]);
  }

  // --- News ------------------------------------------------------------------

  private isOn(id: string): boolean {
    return this.here.get(id)?.connected ?? false;
  }

  private fresh(key: string, quiet: number): boolean {
    if (Date.now() - (this.said.get(key) ?? 0) < quiet) return false;
    this.said.set(key, Date.now());
    return true;
  }

  /** On screen if they have the game open. If they only just left, RUN can still send it to their phone. */
  private reach(id: string, kind: 'online' | 'invite' | 'ask' | 'friends', name: string, room: string, text: string) {
    if (this.isOn(id)) {
      this.sendTo(id, { type: 'ping', kind, name, room });
      return;
    }
    if (!this.players.has(id)) return;
    this.services.notifications
      .send({ recipientProfileIds: [id], template: 'whiteout-friend', params: { name }, data: room ? { room } : {}, fallbackTitle: 'Talonfall', fallbackBody: text })
      .catch((err: unknown) => this.log.warn('push', { err: String(err) }));
  }

  private async show(id: string) {
    if (!this.isOn(id)) return;
    const card = await this.read(id);
    if (!card) return;
    const ids = [...new Set([...card.friends, ...card.asks])].slice(0, 100);
    const cards = ids.length ? await this.services.db.getMany(ids.map(cardKey)) : {};
    const nameOf = (x: string) => (cards[cardKey(x)]?.value as Card | undefined)?.name ?? 'Skier';
    const friends = card.friends.map((x) => ({ id: x, name: nameOf(x), online: this.isOn(x), racing: this.here.get(x)?.busy ?? false }));
    friends.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
    if (this.isOn(id)) this.sendTo(id, { type: 'me', code: card.code, friends, asks: card.asks.map((x) => ({ id: x, name: nameOf(x) })) });
  }

  private async refreshFriends(id: string) {
    try {
      const card = await this.read(id);
      await Promise.all((card?.friends ?? []).filter((f) => this.isOn(f)).map((f) => this.show(f)));
    } catch (err) {
      this.log.warn('refresh', { err: String(err) });
    }
  }
}
