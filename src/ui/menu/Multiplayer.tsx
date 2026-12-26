import { useState } from 'react';
import type { FriendList } from '../../Friends';
import { clock, trackById } from '../../tracks';
import { Head, at } from '../bits';
import { FriendsPanel, type FriendActions } from '../FriendsPanel';
import { FlagIcon, FriendsIcon } from '../icons';
import { Crumb } from './Ride';

interface MultiplayerProps extends FriendActions {
  friends: FriendList;
  /** 'quick' for anyone, 'friends' for a room of your own, or a room code. */
  onJoin: (how: string) => void;
  /** A friend's run waiting to be beaten. */
  rival: { name: string; time: number; track: string } | null;
  onRival: () => void;
}

/** Real people: a race with whoever is out there, a room for friends, and the runs they have sent you. */
export function MultiplayerPage({ friends, onJoin, rival, onRival, ...actions }: MultiplayerProps) {
  const [code, setCode] = useState('');
  return (
    <>
      <Crumb title="Multiplayer">Up to four on the mountain</Crumb>
      <div className="cards two-up" role="group" aria-label="Play with others">
        {(
          [
            ['quick', 'Find a race', 'Line up with whoever is out there', <FlagIcon />, 'card-racing'],
            ['friends', 'Open a lobby', 'Bring your friends to the gate', <FriendsIcon />, 'card-challenges'],
          ] as const
        ).map(([how, name, about, icon, image], i) => (
          <button key={how} type="button" className="card in" data-first={i === 0 || undefined} onClick={() => onJoin(how)}>
            <span className="face">
              <img src={`./ui/${image}.webp`} alt="" draggable={false} />
            </span>
            <span className="edge" />
            {icon}
            <span className="words">
              <b>{name}</b>
              <small>{about}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="page multi">
        <div className="under in" style={at(2)}>
          <section>
            <Head>Room code</Head>
            <form
              className="field"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim().length > 3) onJoin(code.trim());
              }}
            >
              <input value={code} maxLength={8} placeholder="Code from a friend" aria-label="Room code" autoComplete="off" onChange={(e) => setCode(e.currentTarget.value.toUpperCase())} />
              <button type="submit" className="btn" disabled={code.trim().length < 4}>
                Join
              </button>
            </form>
          </section>
          <section>
            <Head>Challenge links</Head>
            {rival ? (
              <div className="line">
                <p>
                  {rival.name} did {clock(rival.time)} on {trackById(rival.track)?.name ?? 'their track'}
                </p>
                <button type="button" className="btn" onClick={onRival}>
                  Race it
                </button>
              </div>
            ) : (
              <p className="note">Finish a race and press Beat my time. Whoever opens the link races your ghost</p>
            )}
          </section>
        </div>
        <div className="sheet side in right" style={at(2)}>
          <FriendsPanel list={friends} {...actions} />
        </div>
      </div>
    </>
  );
}
