import { useState, type ReactNode } from 'react';
import { CHALLENGES, REGIONS, type AlpineResult, type Region } from '../alpine/types';
import { jobCount, type DailyJobs, type JobNews } from '../jobs';
import type { ShareResult } from '../challenge';
import type { RaceResult, RunResult } from '../GameEvents';
import { HEX_BY } from '../medals';
import type { Ranking } from '../ranking';
import { clock } from '../tracks';
import { Board } from './Board';
import { ChallengeVerdict, ShareRunButton } from './Challenge';
import { Fact, Head, Strip, at } from './bits';
import { arrive } from './focus';
import { HeartIcon, StarIcon } from './icons';
import { HexMedal, Medal, TimeMedal } from './Medal';
import { MedalLadder } from './Medals';
import { goalText } from './menu/Ride';
import { calm, countUp, useNode } from './node';
import { Basics, ControlsSection, type SettingsProps } from './Settings';
import './over.css';

const PLACES = ['1st', '2nd', '3rd', '4th'];
const whole = (n: number) => Math.round(n).toLocaleString();

/** A number that rolls up to its value when it appears. */
export function Count({ to, show = whole, wait = 200 }: { to: number; show?: (n: number) => string; wait?: number }) {
  return <span ref={useNode<HTMLSpanElement>((el) => countUp(el, to, show, 1100, wait), [to])} />;
}

const useArrive = () => useNode<HTMLDivElement>((el) => arrive(el), []);

// --- Paused --------------------------------------------------------------------------------------

interface PauseProps {
  /** Where you are, over the title. */
  where: string;
  facts?: [string, string][];
  settings: SettingsProps;
  again: string;
  /** What leaving is called. */
  leave?: string;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  /** The race reads the controller itself while paused. */
  race?: boolean;
}

export function PauseScreen({ where, facts, settings, again, leave = 'Quit to menu', onResume, onRestart, onMenu, race }: PauseProps) {
  const [open, setOpen] = useState(false);
  return (
    <div ref={useArrive()} className="over pause" role="dialog" aria-label="Paused" data-nav={race ? 'keys' : ''}>
      <Strip />
      <div className="lead">
        <h2 className="in">Paused</h2>
        <p className="where in" style={at(1)}>
          {where}
        </p>
        <nav className="stack in" style={at(2)}>
          <button type="button" className="cta" data-first data-back onClick={onResume}>
            Resume
          </button>
          {again && (
            <button type="button" className="btn" onClick={onRestart}>
              {again}
            </button>
          )}
          <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            Settings
          </button>
          <button type="button" className="btn" onClick={onMenu}>
            {leave}
          </button>
        </nav>
        {facts && (
          <dl className="facts in" style={at(3)}>
            {facts.map(([k, v]) => (
              <Fact key={k} name={k}>
                {v}
              </Fact>
            ))}
          </dl>
        )}
      </div>
      {open && (
        <div className="sheet aside in right">
          <div className="scroll">
            <Basics {...settings} />
            <ControlsSection {...settings} />
          </div>
        </div>
      )}
    </div>
  );
}

// --- After a race --------------------------------------------------------------------------------

interface RaceOverProps {
  ranking: Ranking | null;
  result: RunResult;
  race: RaceResult;
  onPlay: () => void;
  onMenu: () => void;
  /** Straight into the race after this one, when it is open. */
  onNext: (() => void) | null;
  onMeet: (id: string) => void;
  /** Others are still racing: go and see. */
  onWatch: (() => void) | null;
  /** Send this run to friends as a "beat my time" link. */
  onShare: () => Promise<ShareResult>;
}

export function RaceOverScreen({ ranking, result, race, onPlay, onMenu, onNext, onMeet, onWatch, onShare }: RaceOverProps) {
  const [met, setMet] = useState<string[]>([]);
  const medal = race.medal;
  // First time under the Hex time: it takes the podium.
  const hexed = !!medal && medal.tier === 4 && medal.was < 4 && !race.online;
  const title = hexed ? 'Hex' : race.hunt ? (race.hunt.escaped ? 'Escaped' : 'Taken') : race.rings ? ['Gold', 'Silver', 'Bronze', 'No medal'][result.place - 1] : PLACES[result.place - 1];
  const notes: ReactNode[] = [];
  if (hexed) notes.push(`You beat ${HEX_BY}'s time`);
  if (medal && !race.online && medal.tier === 3 && medal.was < 3) notes.push('Gold. A hidden medal just showed up');
  if (race.hexSaved) notes.push('Kept as your Hex record here');
  if (race.streak) notes.push(race.streak.extended ? `Daily challenge done. ${race.streak.days} day streak` : `${race.streak.days} day streak. A new track tomorrow`);
  if (race.opened) notes.push(`${race.opened} unlocked`);
  if (race.sleigh) notes.push('Reindeer sleigh unlocked');
  const listed = !race.hunt && !race.rings;
  return (
    <div ref={useArrive()} className="over result" data-nav="keys" data-hexed={hexed || undefined}>
      <Strip />
      <div className="lead">
        <div className="podium in" style={at(1)}>
          {hexed ? <HexMedal size={13} /> : result.place <= 3 && <Medal place={result.place} size={13} />}
          <h2>{title}</h2>
        </div>
        <p className="where in" style={at(2)}>
          {race.track}
        </p>
        <p className="tally-line in" style={at(2)} data-new={race.newBest || undefined}>
          <b>
            <Count to={race.time} show={clock} />
          </b>
          {race.newBest ? 'Personal best' : `Best ${clock(race.bestTime)}`}
        </p>
        {race.vs && <ChallengeVerdict vs={race.vs} time={race.time} />}
        {notes.length > 0 && (
          <ul className="notes in" style={at(3)}>
            {notes.map((n, i) => (
              <li key={i}>
                <StarIcon />
                {n}
              </li>
            ))}
          </ul>
        )}
        <div className="actions in" style={at(5)}>
          <button type="button" className="cta" data-first onClick={onNext ?? onPlay}>
            {race.online ? 'Next online race' : onNext ? 'Next race' : race.hunt ? 'Run again' : 'Race again'}
          </button>
          {onNext && (
            <button type="button" className="btn" onClick={onPlay}>
              Race again
            </button>
          )}
          {race.shareable && <ShareRunButton key={race.time} onShare={onShare} answer={!!race.vs} />}
          {onWatch && (
            <button type="button" className="btn" onClick={onWatch}>
              Watch the rest
            </button>
          )}
          <button type="button" className="btn" data-back onClick={onMenu}>
            Menu
          </button>
        </div>
      </div>
      <div className="sheet aside in right" style={at(3)}>
        <div className="scroll">
          {medal && (
            <section>
              <Head>Medals</Head>
              <MedalLadder times={medal.times} best={Math.max(medal.tier, medal.was) as typeof medal.tier} was={medal.was} size={Math.max(medal.tier, medal.was) >= 3 ? 3.8 : 5} />
            </section>
          )}
          {race.hunt && (
            <dl className="facts">
              <Fact name="Dives dodged">{race.hunt.dodged}</Fact>
              <Fact name="By a feather">{race.hunt.close}</Fact>
              <Fact name="Distance">
                {race.hunt.distance.toLocaleString()} of {race.hunt.length.toLocaleString()} m
              </Fact>
            </dl>
          )}
          {race.rings && (
            <dl className="facts">
              <Fact name="Rings">
                {race.rings[0]} of {race.rings[1]}
              </Fact>
            </dl>
          )}
          {listed && race.daily && ranking?.top.length ? (
            <section>
              <Head note={ranking.rank ? `You are #${ranking.rank.toLocaleString()}` : undefined}>Best today</Head>
              <Board ranking={ranking} />
            </section>
          ) : (
            listed && (
              <section>
                <Head>Finish</Head>
                <ol className="ranks">
                  {race.order.map((o, i) => (
                    <li key={`${o.name}${i}`} data-you={o.you || undefined}>
                      <span>{i + 1}</span>
                      <span>{o.name}</span>
                      {o.id && (
                        <button
                          type="button"
                          className="link"
                          disabled={met.includes(o.id)}
                          onClick={() => {
                            onMeet(o.id!);
                            setMet([...met, o.id!]);
                          }}
                        >
                          {met.includes(o.id) ? 'Asked' : 'Add friend'}
                        </button>
                      )}
                      <b data-out={o.out}>{o.out === 'left' ? 'Left' : o.out ? 'Riding' : clock(o.time)}</b>
                    </li>
                  ))}
                </ol>
              </section>
            )
          )}
        </div>
      </div>
    </div>
  );
}

interface GameOverProps {
  result: RunResult;
  ranking: Ranking | null;
  onPlay: () => void;
  onMenu: () => void;
}

/** The classic endless run: caught, or crashed. */
export function GameOverScreen({ result, ranking, onPlay, onMenu }: GameOverProps) {
  return (
    <div ref={useArrive()} className="over result" data-nav="keys">
      <Strip />
      <div className="lead">
        <h2 className="big in">
          <Count to={result.score} />
        </h2>
        <p className="where in" style={at(1)}>
          {result.reason}
        </p>
        <p className="tally-line in" style={at(2)} data-new={result.isBest || undefined}>
          {result.isBest ? 'New best' : `Best ${result.best.toLocaleString()}`}
        </p>
        <dl className="facts in" style={at(3)}>
          <Fact name="Place">{PLACES[result.place - 1] ?? result.place}</Fact>
          <Fact name="Distance">{Math.floor(result.distance).toLocaleString()} m</Fact>
          {result.thrown >= 1 && <Fact name="Thrown">{Math.round(result.thrown)} m</Fact>}
          {result.bestTrick && <Fact name="Best trick">{result.bestTrick}</Fact>}
        </dl>
        <div className="actions in" style={at(5)}>
          <button type="button" className="cta" data-first onClick={onPlay}>
            Run again
          </button>
          <button type="button" className="btn" data-back onClick={onMenu}>
            Menu
          </button>
        </div>
      </div>
      {ranking && ranking.top.length > 0 && (
        <div className="sheet aside in right" style={at(3)}>
          <div className="scroll">
            <section>
              <Head note={ranking.rank ? `You are #${ranking.rank.toLocaleString()}` : undefined}>Today</Head>
              <Board ranking={ranking} />
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

// --- After a run on the open mountain -------------------------------------------------------------

/** Fills to where you are now, passing through a full bar for every level on the way. */
function LevelBar({ result: r }: { result: AlpineResult }) {
  const bar = useNode<HTMLDivElement>(
    (el) => {
      const fill = el.querySelector<HTMLElement>('i')!;
      const level = el.querySelector<HTMLElement>('b')!;
      const settle = () => {
        fill.style.transform = `scaleX(${r.after.into})`;
        level.textContent = String(r.after.level);
        if (r.after.level > r.before.level) el.dataset['up'] = '';
      };
      if (calm()) return settle();
      let gone = false;
      let now: Animation | undefined;
      const run = async () => {
        let from = r.before.into;
        for (let l = Math.max(r.before.level, r.after.level - 3); l <= r.after.level && !gone; l++) {
          const to = l < r.after.level ? 1 : r.after.into;
          level.textContent = String(l);
          now = fill.animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], { duration: 500 + 900 * (to - from), delay: from === r.before.into ? 900 : 120, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'both' });
          await now.finished;
          from = 0;
          if (l < r.after.level && !gone) level.animate([{ transform: 'scale(1.7)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1)' });
        }
        if (!gone) settle();
      };
      run().catch(() => undefined);
      return () => {
        gone = true;
        now?.cancel();
      };
    },
    [r],
  );
  return (
    <div className="level" ref={bar}>
      <small>Level</small>
      <b>{r.before.level}</b>
      <div>
        <span className="bar">
          <i className="fill" style={{ transform: `scaleX(${r.before.into})` }} />
        </span>
        <p>
          <span className="earned">
            +<Count to={r.xp} wait={500} /> XP
          </span>
          <small>
            {whole(r.after.next)} to level {r.after.level + 1}
          </small>
        </p>
      </div>
    </div>
  );
}

const MODES = { freeride: 'Free Ride', freestyle: 'Freestyle', challenge: 'Challenge', endless: 'Endless', custom: 'Custom map' };

/** What the end of a ride on somebody's map needs to know about it. */
export interface MapRide {
  name: string;
  by: string;
  /** Your own, being tried out before it goes up. */
  testing: boolean;
  posted: boolean;
  posting: boolean;
  liked: boolean | null;
  note: string;
  times: [number, number, number] | null;
}

interface MapOverProps {
  result: AlpineResult;
  map: MapRide;
  unsaved: boolean;
  onAgain: () => void;
  onPost: () => void;
  onLike: () => void;
  onLeave: () => void;
}

/** The end of a map: a time to beat, or for its maker whether it is ready to go up. */
export function MapOverScreen({ result: r, map, unsaved, onAgain, onPost, onLike, onLeave }: MapOverProps) {
  const missed = r.missed ?? 0;
  const next = !map.testing && map.times && r.medal < 3 ? map.times[r.medal as 0 | 1 | 2] : null;
  return (
    <div ref={useArrive()} className="over result" data-nav>
      <Strip />
      <div className="lead">
        <div className="podium in" style={at(1)}>
          {r.medal > 0 && <TimeMedal tier={r.medal} size={11} />}
          <h2 className="big">
            <Count to={r.time} show={clock} />
          </h2>
        </div>
        <p className="where in" style={at(2)}>
          {map.name}
          {map.by && `, by ${map.by}`}
        </p>
        <p className="tally-line in" style={at(2)} data-new={(map.testing ? r.clean : r.newBest) || undefined}>
          {missed > 0 && <b>{missed === 1 ? 'Missed a gate' : `Missed ${missed} gates`}</b>}
          <span>{map.testing ? (r.clean ? 'Clean run. This is the time to beat' : 'Take every gate to post it') : r.newBest ? 'New best' : r.best > 0 ? `Best ${clock(r.best)}` : ''}</span>
          {next !== null && <span>{`${['Bronze', 'Silver', 'Gold'][r.medal]} at ${clock(next)}`}</span>}
        </p>
        <div className="in" style={at(3)}>
          <LevelBar result={r} />
        </div>
        <dl className="facts in" style={at(4)}>
          <Fact name="Distance">{whole(r.distance)} m</Fact>
          <Fact name="Top speed">{whole(r.topSpeed)} km/h</Fact>
          {r.points > 0 && <Fact name="Tricks">{whole(r.points)} pts</Fact>}
          {r.biggestAir > 0 && <Fact name="Biggest air">{r.biggestAir.toFixed(1)} s</Fact>}
          {r.bestTrick && <Fact name="Best trick">{r.bestTrick}</Fact>}
        </dl>
        {(map.note || unsaved) && (
          <p className="note" role="status">
            {map.note || 'Not saved yet. Still trying'}
          </p>
        )}
        <div className="actions in" style={at(5)}>
          {map.testing && r.clean ? (
            <>
              <button type="button" className="cta" data-first disabled={map.posting} onClick={onPost}>
                {map.posting ? 'Posting' : map.posted ? 'Post changes' : 'Post it'}
              </button>
              <button type="button" className="btn" onClick={onAgain}>
                Ride again
              </button>
            </>
          ) : (
            <button type="button" className="cta" data-first onClick={onAgain}>
              Ride again
            </button>
          )}
          {map.liked !== null && (
            <button type="button" className="btn" aria-pressed={map.liked} onClick={onLike}>
              <HeartIcon />
              {map.liked ? 'Liked' : 'Like this map'}
            </button>
          )}
          <button type="button" className="btn" data-back onClick={onLeave}>
            {map.testing ? 'Keep building' : 'Community'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface AlpineOverProps {
  result: AlpineResult;
  region: Region['id'];
  ranking: Ranking | null;
  /** The record has not reached storage yet. */
  unsaved: boolean;
  /** Today's jobs, and the ones this run finished. */
  jobs?: DailyJobs | null;
  news?: JobNews[];
  onAgain: () => void;
  onMenu: () => void;
}

/** Where today's jobs stand after a run on the mountain, and what it just finished. */
function JobsLine({ jobs, news }: { jobs: DailyJobs; news: JobNews[] }) {
  const done = jobs.jobs.filter((j) => j.done >= j.goal).length;
  const all = news.find((n) => n.all);
  const open = jobs.jobs.find((j) => j.done < j.goal);
  return (
    <p className="jobsline in" style={at(4)} data-new={news.length > 0 || undefined}>
      <b>{all ? `All jobs done. ${all.streak} day streak, +1 star` : news.length ? `Job done: ${news.map((n) => n.job.text).join(', ')}` : `Today's jobs ${done}/3`}</b>
      {!all && open && (
        <span>
          Next: {open.text.toLowerCase()} ({jobCount(open)})
        </span>
      )}
    </p>
  );
}

export function AlpineOverScreen({ result: r, region, ranking, unsaved, jobs, news = [], onAgain, onMenu }: AlpineOverProps) {
  const c = r.mode === 'challenge' ? CHALLENGES.find((x) => x.id === r.challenge) : undefined;
  const timed = c?.kind === 'gates';
  const far = r.mode === 'endless';
  const value = timed ? r.time : far ? r.distance : r.points;
  const show = timed ? clock : whole;
  const unit = timed ? '' : far ? 'm' : 'pts';
  const target = c && r.medal < 3 ? c.medals[r.medal as 0 | 1 | 2] : null;
  return (
    <div ref={useArrive()} className="over result" data-nav>
      <Strip />
      <div className="lead">
        <div className="podium in" style={at(1)}>
          {c && r.medal > 0 && <TimeMedal tier={r.medal} size={11} />}
          <h2 className="big">
            <Count to={value} show={show} />
            {unit && <small>{unit}</small>}
          </h2>
        </div>
        <p className="where in" style={at(2)}>
          {c ? c.name : MODES[r.mode]}, {REGIONS.find((x) => x.id === (c?.region ?? region))?.name}
        </p>
        <p className="tally-line in" style={at(2)} data-new={r.newBest || undefined}>
          {c && !r.medal && <b>No medal</b>}
          {r.newBest ? 'New best' : r.best > 0 ? `Best ${show(r.best)}${unit && ` ${unit}`}` : ''}
          {c && target !== null && ` ${['Bronze', 'Silver', 'Gold'][r.medal]} at ${goalText(c, target)}`}
        </p>
        <div className="in" style={at(3)}>
          <LevelBar result={r} />
        </div>
        <dl className="facts in" style={at(4)}>
          {!far && <Fact name="Distance">{whole(r.distance)} m</Fact>}
          {(timed || far) && r.points > 0 && <Fact name="Tricks">{whole(r.points)} pts</Fact>}
          <Fact name="Descent">{whole(r.descent)} m</Fact>
          <Fact name="Top speed">{whole(r.topSpeed)} km/h</Fact>
          {r.biggestAir > 0 && <Fact name="Biggest air">{r.biggestAir.toFixed(1)} s</Fact>}
          {r.bestTrick && <Fact name="Best trick">{r.bestTrick}</Fact>}
          {!timed && <Fact name="Time">{clock(r.time)}</Fact>}
        </dl>
        {jobs && <JobsLine jobs={jobs} news={news} />}
        {unsaved && (
          <p className="note" role="status">
            Not saved yet. Still trying
          </p>
        )}
        <div className="actions in" style={at(5)}>
          <button type="button" className="cta" data-first onClick={onAgain}>
            {c ? 'Try again' : 'Drop in again'}
          </button>
          <button type="button" className="btn" data-back onClick={onMenu}>
            Menu
          </button>
        </div>
      </div>
      {ranking && ranking.top.length > 0 && (
        <div className="sheet aside in right" style={at(3)}>
          <div className="scroll">
            <section>
              <Head note={ranking.rank ? `You are #${ranking.rank.toLocaleString()}` : undefined}>Today</Head>
              <Board ranking={ranking} />
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
