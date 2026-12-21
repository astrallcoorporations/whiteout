import { useState, type MouseEvent } from 'react';
import type { ShareOutcome, ShareResult } from '../challenge';
import type { RaceResult } from '../GameEvents';
import { clock } from '../tracks';
import './challenge.css';

/** Drop focus once pressed, as the other menu buttons do, so Space drives the game again. */
const pick = (act: () => void) => (e: MouseEvent<HTMLElement>) => {
  e.currentTarget.blur();
  act();
};

/** On the race card: who sent you here and the time to beat. */
export function ChallengeBanner({ name, time }: { name: string; time: number }) {
  return (
    <div className="challenge-banner">
      <p>{name} challenged you</p>
      <b>Beat {clock(time)}</b>
    </div>
  );
}

/** After the race: how you did against the friend's ghost. */
export function ChallengeVerdict({
  vs,
  time,
}: {
  vs: NonNullable<RaceResult['vs']>;
  time: number;
}) {
  const gap = Math.abs(vs.time - time).toFixed(2);
  return time < vs.time ? (
    <p className="challenge-verdict won">
      You beat {vs.name} by {gap}s
    </p>
  ) : (
    <p className="challenge-verdict">
      {vs.name} was {gap}s faster
    </p>
  );
}

const SAID: Record<Exclude<ShareOutcome, 'cancelled'>, string> = {
  shared: 'Challenge sent',
  copied: 'Link copied',
  failed: 'Could not share',
};

/** Sends this run as a link. Whoever opens it races your ghost. */
export function ShareRunButton({
  onShare,
  answer,
}: {
  onShare: () => Promise<ShareResult>;
  answer: boolean;
}) {
  const [state, setState] = useState<Exclude<ShareOutcome, 'cancelled'> | 'sending' | null>(null);
  const [link, setLink] = useState('');
  const send = () => {
    setState('sending');
    void onShare().then(
      (r) => {
        setState(r.outcome === 'cancelled' ? null : r.outcome);
        setLink(r.link ?? '');
      },
      () => setState('failed'),
    );
  };
  return (
    <>
      <button
        type="button"
        className="challenge-btn"
        disabled={state === 'sending'}
        onClick={pick(send)}
      >
        {state === null
          ? answer
            ? 'Send it back'
            : 'Beat my time'
          : state === 'sending'
            ? 'Sending'
            : state === 'failed'
              ? `${SAID.failed}. Try again`
              : SAID[state]}
      </button>
      {state === 'failed' && link && (
        <label className="challenge-link">
          Copy this link and send it
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </>
  );
}
