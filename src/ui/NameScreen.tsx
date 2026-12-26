import { useState, type FormEvent } from 'react';
import { NAME_MAX, cleanName, nameOk, suggestName } from '../player';
import { Wordmark } from './Wordmark';
import { Strip, at } from './bits';

interface NameProps {
  /** The name to start from: the current one when changing it, a suggestion the first time. */
  start: string;
  onDone: (name: string) => void;
  /** Back without changing anything. Not there the first time, when a name is needed. */
  onCancel: (() => void) | null;
  /** Open the keyboard straight away, where there is a real one. */
  focus: boolean;
}

/** Who you ride as: on the daily board, and on the challenges you send friends. */
export function NameScreen({ start, onDone, onCancel, focus }: NameProps) {
  const [name, setName] = useState(start);
  const [tried, setTried] = useState(false);
  const ok = nameOk(name);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (ok) onDone(cleanName(name));
  };
  return (
    <div className="over name-screen" role="dialog" aria-labelledby="name-title" data-nav>
      <Strip />
      <form onSubmit={submit}>
        {!onCancel && (
          <div className="in" style={at(0)}>
            <Wordmark />
          </div>
        )}
        <h2 id="name-title" className="in" style={at(1)}>
          {onCancel ? 'Change your name' : 'Who is riding?'}
        </h2>
        <p className="in" style={at(2)}>
          It goes on the daily leaderboard and on the runs you send friends
        </p>
        <div className="field in" style={at(3)}>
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
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="button" className="btn" onClick={() => setName(suggestName(true))}>
            Random
          </button>
        </div>
        <p className="note in" style={at(3)} data-bad={(tried && !ok) || undefined}>
          {tried && !ok ? 'At least 2 letters or numbers' : `Up to ${NAME_MAX} characters. You can change it later`}
        </p>
        <div className="go in" style={at(4)}>
          <button type="submit" className="cta" data-first>
            {onCancel ? 'Save' : 'Enter the mountain'}
          </button>
          {onCancel && (
            <button type="button" className="link" data-back onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
