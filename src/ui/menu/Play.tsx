import { useState, type ReactNode } from 'react';
import { liveStreak, todayDay, type DailyState } from '../../daily';
import { jobCount, liveJobStreak, type DailyJobs } from '../../jobs';
import { medalTimes } from '../../medals';
import { OUTFITS } from '../../models';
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
  /** Today's three jobs. */
  jobs: DailyJobs | null;
  /** Days since the last visit. */
  away: number;
  stars: number;
  best: number | null;
  board: Ranking | null;
  onEvent: () => void;
  /** Midnight passed with the menu open. */
  onNewDay: () => void;
}

export function PlayPage({ from, onPage, daily, jobs, away, stars, best, board, onEvent, onNewDay }: PlayProps) {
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
  const soon = useNode<HTMLTimeElement>(
    (el) => {
      const tell = () => (el.textContent = untilTomorrow());
      tell();
      const timer = setInterval(tell, 1000);
      return () => clearInterval(timer);
    },
    [jobs?.day],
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

      {jobs && <JobsBoard jobs={jobs} away={away} stars={stars} soon={soon} onOpen={() => onPage('progression')} />}

      <div className="motto in right" style={{ '--i': 5 } as React.CSSProperties} data-off={jobs ? true : undefined} aria-hidden="true">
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

interface JobsBoardProps {
  jobs: DailyJobs;
  away: number;
  stars: number;
  /** Where the time to tomorrow's jobs is written. */
  soon: (el: HTMLTimeElement | null) => void;
  onOpen: () => void;
}

/** Today's three jobs on the front page: the reason to come back tomorrow is on show from the first visit. */
function JobsBoard({ jobs, away, stars, soon, onOpen }: JobsBoardProps) {
  const streak = liveJobStreak(jobs);
  const left = jobs.jobs.filter((j) => j.done < j.goal).length;
  const all = left === 0;
  const next = OUTFITS.find((o) => o.stars > stars);
  const head = all ? `${streak} day streak` : streak > 0 ? (away === 1 ? `Welcome back. ${streak} day streak` : `Keep your ${streak} day streak`) : 'All three: +1 star';
  return (
    <button type="button" className="jobsboard in right" style={{ '--i': 5 } as React.CSSProperties} data-all={all || undefined} onClick={onOpen} aria-label={`Today's jobs, ${3 - left} of 3 done. ${head}`}>
      <span className="head">
        <b>Today's jobs</b>
        <small>
          {streak > 0 && (
            <span className="warm">
              <FlameIcon />
            </span>
          )}
          {head}
        </small>
      </span>
      {jobs.jobs.map((j) => (
        <span key={j.kind} className="job" data-done={j.done >= j.goal || undefined}>
          <span className="what">
            {j.done >= j.goal && <TickIcon />}
            {j.text}
          </span>
          <b>{jobCount(j)}</b>
          <span className="bar">
            <i style={{ transform: `scaleX(${Math.min(1, j.done / j.goal)})` }} />
          </span>
        </span>
      ))}
      <span className="foot">
        {all ? (
          <>
            New jobs in <time ref={soon} />
          </>
        ) : next ? (
          <>
            <StarIcon /> {stars}/{next.stars} for the {next.name} outfit
          </>
        ) : (
          <>
            <StarIcon /> {stars} stars
          </>
        )}
      </span>
    </button>
  );
}
