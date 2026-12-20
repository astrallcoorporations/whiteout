import { useState } from 'react';
import type { Lobby } from '../Online';
import { MAX_RACERS } from '../rooms/protocol';
import { OUTFITS } from '../models';
import type { FriendList } from '../Friends';
import { FriendsPanel } from './FriendsPanel';
import { Face } from './Medal';
import { pick } from './Home';

interface LobbyProps {
  /** Null before you have chosen how to race. */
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
}

/** Counts down on its own in CSS, so nothing here has to re-render every second. */
const Countdown = ({ until }: { until: number }) => {
  const seconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return <i key={until} className="starting" style={{ animationDuration: `${seconds}s` }} />;
};

/** Race real people: find anyone, or bring your own friends. */
export function LobbyScreen({ lobby, onJoin, onGo, onInvite, onBack, friends, onAdd, onAccept, onDrop, onInviteFriend }: LobbyProps) {
  const [code, setCode] = useState('');
  const here = lobby?.status === 'waiting' || lobby?.status === 'racing' ? lobby : null;
  const ready = here?.seats.filter((s) => s.ready).length ?? 0;
  return (
    <div className="screen home lobby">
      <header>
        <h1>Online</h1>
        <button type="button" className="text-btn" onClick={pick(onBack)}>
          Back
        </button>
      </header>
      <main>
        {here ? (
          <section className="panel room">
            <p>{here.track}</p>
            <h2>{ready < 2 ? (here.hold ? 'Waiting for friends' : 'Finding racers') : here.goAt || here.status === 'racing' ? 'Get ready' : 'Ready when you are'}</h2>
            {ready < 2 && !here.hold && <p className="note">If nobody shows up you race Moose, Yuki and Bjorn</p>}
            {here.goAt && <Countdown until={here.goAt} />}
            <ol>
              {Array.from({ length: MAX_RACERS }, (_, i) => {
                const seat = here.seats[i];
                return (
                  <li key={seat?.id ?? i} className={seat?.id === here.you ? 'you' : undefined} data-empty={!seat || undefined}>
                    {seat && <Face outfit={OUTFITS[seat.look] ?? OUTFITS[0]!} />}
                    <span>{seat ? seat.name : 'Open'}</span>
                  </li>
                );
              })}
            </ol>
            <p>
              Code <b className="code">{here.code}</b>
            </p>
            <div className="actions">
              {here.hold && (
                <button type="button" className="cta" disabled={ready < 2} onClick={pick(onGo)}>
                  Start
                </button>
              )}
              <button type="button" className={here.hold ? 'text-btn' : 'cta'} onClick={pick(onInvite)}>
                Share a link
              </button>
            </div>
          </section>
        ) : (
          <section className="panel room">
            <h2>{lobby?.status === 'joining' ? 'Connecting' : lobby?.status === 'error' ? lobby.message : 'Race real people'}</h2>
            {lobby?.status !== 'joining' && (
              <>
                <div className="actions">
                  <button type="button" className="cta" onClick={pick(() => onJoin('quick'))}>
                    Quick race
                  </button>
                  <button type="button" className="text-btn" onClick={pick(() => onJoin('friends'))}>
                    Race friends
                  </button>
                </div>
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
              </>
            )}
          </section>
        )}
        <FriendsPanel list={friends} onAdd={onAdd} onAccept={onAccept} onDrop={onDrop} onInvite={onInviteFriend} />
      </main>
    </div>
  );
}
