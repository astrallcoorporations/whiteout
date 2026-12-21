import { TODAY_DAY, liveStreak, type DailyState } from '../daily';
import type { Ranking } from '../ranking';
import { TODAY, clock, hoursLeft } from '../tracks';
import { pick } from './Home';

interface DailyCardProps {
  /** Today's track is the one on the card below. */
  on: boolean;
  best: number | null;
  daily: DailyState | null;
  /** Today's board, when RUN has one for us. */
  board: Ranking | null;
  onOpen: () => void;
  onPlay: () => void;
}

/** Today's challenge at the top of the menu: one tap shows it, a second races it. */
export function DailyCard({ on, best, daily, board, onOpen, onPlay }: DailyCardProps) {
  const streak = daily ? liveStreak(daily) : 0;
  const done = daily !== null && daily.last >= TODAY_DAY;
  const facts = [
    best !== null ? `Best ${clock(best)}` : 'Not raced yet',
    board?.rank ? `#${board.rank.toLocaleString()} of ${board.total.toLocaleString()}` : null,
    `New in ${hoursLeft()} h`,
  ].filter(Boolean);
  return (
    <button
      type="button"
      className="daily-card"
      aria-pressed={on}
      aria-label={`Daily challenge, ${TODAY.name}, ${TODAY.twist ?? ''}. ${facts.join('. ')}. ${streak} day streak`}
      onClick={pick(on ? onPlay : onOpen)}
    >
      <span className="daily-text">
        <span className="daily-tag">Daily challenge{done ? ' · done today' : ''}</span>
        <span className="daily-name">
          <b>{TODAY.name}</b>
          {TODAY.twist && <i>{TODAY.twist}</i>}
        </span>
        <span className="daily-facts">{facts.join('  ·  ')}</span>
      </span>
      <span className="daily-streak" data-done={done || undefined}>
        <b>{streak}</b>
        <small>day streak</small>
      </span>
      <span className="daily-go">{on ? 'Race' : 'Go'}</span>
    </button>
  );
}
