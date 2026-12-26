import { useState, type ReactNode } from 'react';
import { liveStreak, todayDay, type DailyState } from '../../daily';
import { medalTimes } from '../../medals';
import type { Ranking } from '../../ranking';
import { TODAY, clock } from '../../tracks';
import { EndlessIcon, FlagIcon, FlameIcon, MountainIcon, StarIcon, TickIcon, TrickIcon, TrophyIcon } from '../icons';
import { useNode } from '../node';
import { Peak } from '../Wordmark';
import type { Page } from './Menu';

const CARDS: [Page, string, string, ReactNode][] = [
  ['freeride', 'Free Ride', 'Explore the mountain', <MountainIcon />],
  ['racing', 'Racing', 'Compete in downhill races', <FlagIcon />],
  ['freestyle', 'Freestyle', 'Pull off tricks & combos', <TrickIcon />],
  ['challenges', 'Challenges', 'Take on unique challenges', <StarIcon />],
  ['endless', 'Endless', 'How far can you go?', <EndlessIcon />],
];

const DAY = 86_400_000;
const two = (n: number) => String(n).padStart(2, '0');

/** Time to the next daily track, down to the second once it is close. */
function untilTomorrow(): string {
  const s = Math.floor((DAY - (Date.now() % DAY)) / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m` : `${Math.floor(s / 60)}m ${two(s % 60)}s`;
}

interface PlayProps {
  /** The card you came back from. */
  from: Page;
  onPage: (page: Page) => void;
  daily: DailyState | null;
  best: number | null;
  board: Ranking | null;
  onEvent: () => void;
  /** Midnight passed with the menu open. */
  onNewDay: () => void;
}

export function PlayPage({ from, onPage, daily, best, board, onEvent, onNewDay }: PlayProps) {
  const [lit, setLit] = useState(() => Math.max(0, CARDS.findIndex(([id]) => id === from)));
  const left = useNode<HTMLTimeElement>(
    (el) => {
      const day = todayDay();
      const tell = () => {
        el.textContent = untilTomorrow();
        if (Math.floor(Date.now() / DAY) !== day) onNewDay();
      };
      tell();
      const timer = setInterval(tell, 1000);
      return () => clearInterval(timer);
    },
    [TODAY.id],
  );
  const done = daily !== null && daily.last >= todayDay();
  const streak = daily ? liveStreak(daily) : 0;
  const gold = medalTimes(TODAY)?.gold;
  return (
    <>
      <div className="cards" role="group" aria-label="Play">
        {CARDS.map(([id, name, about, icon], i) => (
          <button key={id} type="button" className="card in" data-lit={lit === i || undefined} data-first={lit === i || undefined} onFocus={() => setLit(i)} onPointerEnter={() => setLit(i)} onClick={() => onPage(id)}>
            <span className="face">
              <img src={`./ui/card-${id}.webp`} alt="" draggable={false} />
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

      <button type="button" className="event in right" style={{ '--i': 3 } as React.CSSProperties} onClick={onEvent}>
        <span className="board">
          <span className="top">
            <span className="live">
              <i />
              Live event
            </span>
            <time ref={left} />
            <span className="name">{TODAY.name}</span>
            <span className="about">{TODAY.about}</span>
          </span>
          <img src="./ui/event.webp" alt="" draggable={false} />
          <span className="pays">
            <small>{done ? 'Done today' : 'Rewards'}</small>
            <span>
              {done ? (
                <>
                  <span>
                    <TickIcon />
                    {streak} day streak
                  </span>
                  <span>
                    <TrophyIcon />
                    {board?.rank ? `#${board.rank.toLocaleString()} today` : best !== null ? `Best ${clock(best)}` : 'Finished'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <span className="warm">
                      <FlameIcon />
                    </span>
                    {streak + 1} day streak
                  </span>
                  {gold !== undefined && (
                    <span>
                      <span className="warm">
                        <TrophyIcon />
                      </span>
                      Gold {clock(gold)}
                    </span>
                  )}
                </>
              )}
            </span>
          </span>
        </span>
      </button>

      <div className="motto in right" style={{ '--i': 5 } as React.CSSProperties} aria-hidden="true">
        <p>
          <span>Ski</span>
          <span>Sledge</span>
          <span>Explore</span>
        </p>
        <div>
          <Peak />
        </div>
      </div>
    </>
  );
}
