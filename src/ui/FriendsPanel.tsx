import { useState } from 'react';
import type { FriendList } from '../Friends';
import { Head } from './bits';

export interface FriendActions {
  onAdd: (code: string) => void;
  onAccept: (id: string) => void;
  onDrop: (id: string) => void;
  onInvite: (id: string) => void;
  onWatch: (id: string) => void;
}

/** Your code, who wants in, and who is around. */
export function FriendsPanel({ list, onAdd, onAccept, onDrop, onInvite, onWatch }: FriendActions & { list: FriendList }) {
  const [code, setCode] = useState('');
  const [sure, setSure] = useState('');
  const short = code.trim().length < 4;
  return (
    <section className="friends scroll" aria-label="Friends">
      <Head note={list.code ? <>Your code <b className="code">{list.code}</b></> : undefined}>Friends</Head>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          if (short) return;
          onAdd(code.trim());
          setCode('');
        }}
      >
        <input value={code} maxLength={8} placeholder="Friend's code" aria-label="Friend's code" autoComplete="off" onChange={(e) => setCode(e.currentTarget.value.toUpperCase())} />
        <button type="submit" className="btn" disabled={short}>
          Add
        </button>
      </form>
      {list.note && <p className="note">{list.note}</p>}
      <ul>
        {list.asks.map((a) => (
          <li key={a.id}>
            <span>
              {a.name}
              <small>wants to be friends</small>
            </span>
            <button type="button" className="btn" onClick={() => onAccept(a.id)}>
              Accept
            </button>
            <button type="button" className="link" onClick={() => onDrop(a.id)}>
              No
            </button>
          </li>
        ))}
        {list.friends.map((f) => (
          <li key={f.id} data-online={f.online || undefined}>
            <span>
              {f.name}
              <small>{f.online ? (f.racing ? 'Racing now' : 'Online') : 'Offline'}</small>
            </span>
            {f.online && (
              <button type="button" className="btn" onClick={() => (f.racing ? onWatch(f.id) : onInvite(f.id))}>
                {f.racing ? 'Watch' : 'Invite'}
              </button>
            )}
            <button
              type="button"
              className="link"
              aria-label={`Remove ${f.name}`}
              onClick={() => {
                if (sure === f.id) onDrop(f.id);
                setSure(sure === f.id ? '' : f.id);
              }}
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
