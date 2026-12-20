import { useState } from 'react';
import type { FriendList } from '../Friends';
import { pick } from './Home';

interface FriendsProps {
  list: FriendList;
  onAdd: (code: string) => void;
  onAccept: (id: string) => void;
  onDrop: (id: string) => void;
  onInvite: (id: string) => void;
  onWatch: (id: string) => void;
}

/** Your code, who wants in, and who is around. */
export function FriendsPanel({ list, onAdd, onAccept, onDrop, onInvite, onWatch }: FriendsProps) {
  const [code, setCode] = useState('');
  const [sure, setSure] = useState('');
  const short = code.trim().length < 4;
  return (
    <section className="panel room friends" aria-label="Friends">
      <h2>Friends</h2>
      {list.code && (
        <p>
          Your code <b className="code">{list.code}</b>
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (short) return;
          onAdd(code);
          setCode('');
        }}
      >
        <input value={code} maxLength={8} placeholder="Friend's code" aria-label="Friend's code" autoComplete="off" onChange={(e) => setCode(e.currentTarget.value.toUpperCase())} />
        <button type="submit" className="text-btn" disabled={short}>
          Add
        </button>
      </form>
      {list.note && <p className="note">{list.note}</p>}
      <ul>
        {list.asks.map((a) => (
          <li key={a.id}>
            <span>{a.name}</span>
            <button type="button" className="text-btn" onClick={pick(() => onAccept(a.id))}>
              Accept
            </button>
            <button type="button" className="text-btn quiet" onClick={pick(() => onDrop(a.id))}>
              No
            </button>
          </li>
        ))}
        {list.friends.map((f) => (
          <li key={f.id} data-online={f.online || undefined}>
            <span>{f.name}</span>
            {f.online && f.racing && (
              <button type="button" className="text-btn" onClick={pick(() => onWatch(f.id))}>
                Watch
              </button>
            )}
            {f.online && !f.racing && (
              <button type="button" className="text-btn" onClick={pick(() => onInvite(f.id))}>
                Invite
              </button>
            )}
            <button
              type="button"
              className="text-btn quiet"
              aria-label={`Remove ${f.name}`}
              onClick={pick(() => {
                if (sure === f.id) onDrop(f.id);
                setSure(sure === f.id ? '' : f.id);
              })}
            >
              {sure === f.id ? 'Sure?' : 'Remove'}
            </button>
          </li>
        ))}
      </ul>
      {!list.friends.length && !list.asks.length && <p className="note">Swap codes with a friend, or add people after you race them</p>}
    </section>
  );
}
