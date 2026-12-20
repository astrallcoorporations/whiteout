import { useState } from 'react';
import type { FriendList } from '../Friends';
import type { Lobby } from '../Online';
import { EMOTES, MAX_RACERS } from '../rooms/protocol';
import { FriendsPanel } from './FriendsPanel';
import { pick } from './Home';

interface LobbyProps {
  lobby: Lobby | null;
  onJoin: (how: string) => void;
  onGo: () => void;
  onInvite: () => void;
  onBack: () => void;
  friends: FriendList;
  onAdd: (code: string) => void;
  onAccept: (id: string) => void;
  onDrop: (id: string) => void;
  onInviteFriend: (id: string) => void;
  onWatchFriend: (id: string) => void;
  onEmote: (n: number) => void;
}

/** The bar empties on its own in CSS, so nothing here has to re-render every second. */
const Countdown = ({ until }: { until: number }) => <i key={until} className="starting" style={{ animationDuration: `${Math.max(1, Math.ceil((until - Date.now()) / 1000))}s` }} />;

/** Everyone in the party stands on the snow in front of you, with their name at their feet. Empty places are a plus. */
export function LobbyScreen({ lobby, onJoin, onGo, onInvite, onBack, friends, onAdd, onAccept, onDrop, onInviteFriend, onWatchFriend, onEmote }: LobbyProps) {
  const [inviting, setInviting] = useState(false);
  const [code, setCode] = useState('');
  const here = lobby?.status === 'waiting' || lobby?.status === 'racing' ? lobby : null;
  const me = here?.seats.find((s) => s.id === here.you);
  const party = here ? [me, ...here.seats.filter((s) => s.id !== here.you)] : [];
  const ready = here?.seats.filter((s) => s.ready).length ?? 0;
  const searching = here !== null && !here.hold;
  const waiting = friends.asks.length;
  const title = !here ? (lobby?.status === 'error' ? lobby.message : 'Connecting') : here.goAt && ready > 1 ? 'Get ready' : searching ? 'Finding racers' : party.length > 1 ? 'Your party' : 'Your lobby';
  return (
    <div className="screen lobby">
      <header>
        <div>
          <h1>{title}</h1>
          {here && <p>{searching && ready < 2 ? 'Nobody in 20 seconds? You race Moose, Yuki and Bjorn' : `Next up: ${here.track}`}</p>}
          {here?.goAt && <Countdown until={here.goAt} />}
        </div>
        <nav>
          <button type="button" className="text-btn" aria-expanded={inviting} onClick={pick(() => setInviting(!inviting))}>
            Friends{waiting ? ` (${waiting})` : ''}
          </button>
          <button type="button" className="text-btn" onClick={pick(onBack)}>
            Leave
          </button>
        </nav>
      </header>

      {inviting && (
        <aside>
          {here && (
            <section className="share">
              <h2>Bring somebody</h2>
              <p>
                Room code <b className="code">{here.code}</b>
              </p>
              <div className="actions">
                {here.link && (
                  <a href={`https://wa.me/?text=${encodeURIComponent(`Race me down the mountain: ${here.link}`)}`} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                )}
                <button type="button" onClick={pick(onInvite)}>
                  Copy link
                </button>
              </div>
              <p className="note">Paste the link in Discord or Instagram. It opens right in this lobby</p>
              {here.qr && <img src={here.qr} alt="Scan to join this lobby" width="132" height="132" />}
            </section>
          )}
          <FriendsPanel list={friends} onAdd={onAdd} onAccept={onAccept} onDrop={onDrop} onInvite={onInviteFriend} onWatch={onWatchFriend} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim().length > 3) onJoin(code);
            }}
          >
            <input value={code} maxLength={8} placeholder="Room code" aria-label="Room code" autoComplete="off" onChange={(e) => setCode(e.currentTarget.value.toUpperCase())} />
            <button type="submit" className="text-btn" disabled={code.trim().length < 4}>
              Join
            </button>
          </form>
        </aside>
      )}

      <footer>
        {here && (
          <ol>
            {Array.from({ length: MAX_RACERS }, (_, i) => {
              const seat = party[i];
              return (
                <li key={seat?.id ?? i} data-said={(seat && here.said[seat.id]) || undefined} className={i === 0 ? 'you' : undefined}>
                  {seat ? (
                    <b>{i === 0 ? `${seat.name} (you)` : seat.name}</b>
                  ) : (
                    <button type="button" className="plus" aria-label="Invite somebody" onClick={pick(() => setInviting(true))}>
                      +
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {here && party.length > 1 && (
          <div className="emotes" role="group" aria-label="Say something">
            {EMOTES.map((e, i) => (
              <button key={e} type="button" onClick={pick(() => onEmote(i))}>
                {e}
              </button>
            ))}
          </div>
        )}
        {here ? (
          <button type="button" className="cta" disabled={searching} onClick={pick(() => (ready > 1 ? onGo() : onJoin('quick')))}>
            {searching ? 'Searching' : ready > 1 ? 'Start race' : 'Find a race'}
          </button>
        ) : (
          lobby?.status === 'error' && (
            <button type="button" className="cta" onClick={pick(() => onJoin('friends'))}>
              Try again
            </button>
          )
        )}
      </footer>
    </div>
  );
}
