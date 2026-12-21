import { useState, type FormEvent } from 'react';
import { NAME_MAX, cleanName, nameOk, suggestName } from '../player';
import { pick } from './Home';

interface NameProps {
  /** The name to start from: the current one when changing it, a suggestion the first time. */
  start: string;
  onDone: (name: string) => void;
  /** Back without changing anything. Not there the first time, when a name is needed. */
  onCancel: (() => void) | null;
  /** Open the keyboard straight away, where there is a real one. */
  focus: boolean;
}

/** Who you race as: on the daily board, and on the challenges you send friends. */
export function NameScreen({ start, onDone, onCancel, focus }: NameProps) {
  const [name, setName] = useState(start);
  const [tried, setTried] = useState(false);
  const ok = nameOk(name);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setTried(true);
    if (ok) onDone(cleanName(name));
  };
  return (
    <div className="screen name-screen" role="dialog" aria-labelledby="name-title">
      <form className="name-card" onSubmit={submit}>
        <p className="name-kicker">{onCancel ? 'Change name' : 'Welcome to Talonfall'}</p>
        <h2 id="name-title">Pick your name</h2>
        <p className="name-why">It goes on the daily leaderboard and on the challenges you send friends.</p>
        <div className="name-field">
          <input
            type="text"
            value={name}
            maxLength={NAME_MAX + 4}
            autoFocus={focus}
            autoComplete="nickname"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="go"
            aria-label="Your name"
            aria-invalid={tried && !ok}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="button" className="name-roll" aria-label="Random name" onClick={pick(() => setName(suggestName(true)))}>
            Roll
          </button>
        </div>
        <p className="name-hint" data-bad={(tried && !ok) || undefined}>
          {tried && !ok ? 'At least 2 letters or numbers' : `Up to ${NAME_MAX} characters. You can change it later`}
        </p>
        <div className="name-actions">
          <button type="submit" className="cta">
            {onCancel ? 'Save' : 'Start'}
          </button>
          {onCancel && (
            <button type="button" className="text-btn" onClick={pick(onCancel)}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
