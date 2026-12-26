import { useState } from 'react';
import type { FriendList } from '../Friends';
import type { Lobby } from '../Online';
import { EMOTES, MAX_RACERS } from '../rooms/protocol';
import { FriendsPanel, type FriendActions } from './FriendsPanel';
import { Head, Strip, at } from './bits';
import { PlusIcon } from './icons';

interface LobbyProps extends FriendActions {
  lobby: Lobby | null;
  onJoin: (how: string) => void;
  onGo: () => void;
  onInviteLink: () => void;
  onBack: () => void;
  friends: FriendList;
  onEmote: (n: number) => void;
}

/** The bar empties on its own in CSS, so nothing here has to re-render every second. */
const Countdown = ({ until }: { until: number }) => (
  <span key={until} className="bar starting">
    <i style={{ animationDuration: `${Math.max(1, Math.ceil((until - Date.now()) / 1000))}s` }} />
  </span>
);

/** Everyone in the party stands on the snow in front of you, with their name at their feet. Empty places are a plus. */
export function LobbyScreen({ lobby, onJoin, onGo, onInviteLink, onBack, friends, onEmote, ...actions }: LobbyProps) {
  const [inviting, setInviting] = useState(false);
  const here = lobby?.status === 'waiting' || lobby?.status === 'racing' ? lobby : null;
  const me = here?.seats.find((s) => s.id === here.you);
  const party = here ? [me, ...here.seats.filter((s) => s.id !== here.you)] : [];
  const ready = here?.seats.filter((s) => s.ready).length ?? 0;
  const searching = here !== null && !here.hold;
  const waiting = friends.asks.length;
  const title = here?.shaky ? 'Reconnecting' : !here ? (lobby?.status === 'error' ? lobby.message : 'Connecting') : here.goAt && ready > 1 ? 'Get ready' : searching ? 'Finding racers' : party.length > 1 ? 'Your party' : 'Your lobby';
  return (
    <div className="over lobby" data-nav>
      <Strip />
      <header className="in">
        <h2>{title}</h2>
        {here && <p>{searching && ready < 2 ? 'Nobody in 20 seconds? You race Moose, Yuki and Bjorn' : `Next up: ${here.track}`}</p>}
        {here?.goAt && <Countdown until={here.goAt} />}
      </header>
      <nav className="in right">
        <button type="button" className="btn" aria-expanded={inviting} onClick={() => setInviting(!inviting)}>
          Friends{waiting ? ` (${waiting})` : ''}
        </button>
        <button type="button" className="btn" data-back onClick={onBack}>
          Leave
        </button>
      </nav>

      {inviting && (
        <aside className="sheet in right">
          {here && (
            <section className="share">
              <Head note={<>Room <b className="code">{here.code}</b></>}>Bring somebody</Head>
              <div className="go">
                <button type="button" className="btn" onClick={onInviteLink}>
                  Copy link
                </button>
                {here.link && (
                  <a className="link" href={`https://wa.me/?text=${encodeURIComponent(`Race me down the mountain: ${here.link}`)}`} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                )}
              </div>
              {here.qr && <img src={here.qr} alt="Scan to join this lobby" width="132" height="132" />}
            </section>
          )}
          <FriendsPanel list={friends} {...actions} />
        </aside>
      )}

      <footer>
        {here && (
          <ol className="in" style={at(2)}>
            {Array.from({ length: MAX_RACERS }, (_, i) => {
              const seat = party[i];
              return (
                <li key={seat?.id ?? i} data-said={(seat && here.said[seat.id]) || undefined} data-you={i === 0 || undefined}>
                  {seat ? (
                    <b>{i === 0 ? `${seat.name} (you)` : seat.name}</b>
                  ) : (
                    <button type="button" aria-label="Invite somebody" onClick={() => setInviting(true)}>
                      <PlusIcon />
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
              <button key={e} type="button" className="link" onClick={() => onEmote(i)}>
                {e}
              </button>
            ))}
          </div>
        )}
        {here ? (
          <button type="button" className="cta" data-first disabled={searching} onClick={() => (ready > 1 ? onGo() : onJoin('quick'))}>
            {searching ? 'Searching' : ready > 1 ? 'Start race' : 'Find a race'}
          </button>
        ) : (
          lobby?.status === 'error' && (
            <button type="button" className="cta" data-first onClick={() => onJoin('friends')}>
              Try again
            </button>
          )
        )}
      </footer>
    </div>
  );
}
