import { useState } from 'react';
import type { RaceResult, RunResult } from '../GameEvents';
import type { ShareResult } from '../challenge';
import { ChallengeVerdict, ShareRunButton } from './Challenge';
import type { Ranking } from '../ranking';
import { clock } from '../tracks';
import { Board } from './Board';
import { pick } from './Home';
import { HexMedal, Medal } from './Medal';
import { MedalLadder } from './Medals';
import { HEX_BY } from '../medals';
import { Settings, type SettingsProps } from './Settings';

const PLACES = ['1st', '2nd', '3rd', '4th'];

interface PauseProps extends SettingsProps {
  track: string;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
}

export function PauseScreen({ track, onResume, onRestart, onMenu, ...settings }: PauseProps) {
  return (
    <div className="screen pause" role="dialog" aria-label="Paused">
      <div className="pause-main">
        <p className="reason">{track}</p>
        <h2>Paused</h2>
        <nav>
          <button type="button" className="cta" onClick={pick(onResume)}>
            Resume
          </button>
          <button type="button" className="row" onClick={pick(onRestart)}>
            Restart race
          </button>
          <button type="button" className="row" onClick={pick(onMenu)}>
            Quit to home
          </button>
        </nav>
      </div>
      <Settings {...settings} />
    </div>
  );
}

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
  const meet = (id: string) => {
    onMeet(id);
    setMet([...met, id]);
  };
  const medal = race.medal;
  // First time under the Hex time: it takes the podium.
  const hexed = !!medal && medal.tier === 4 && medal.was < 4 && !race.online;
  return (
    <div className={hexed ? 'screen over hexed' : 'screen over'}>
      <p className="reason">{race.track}</p>
      {hexed ? (
        <div className="podium hex-reveal">
          <HexMedal size={190} />
          <div className="final">HEX</div>
          <p>You beat {HEX_BY}'s time</p>
        </div>
      ) : (
        <div className="podium">
          {result.place <= 3 && <Medal place={result.place} size={190} />}
          <div className="final">{race.hunt ? (race.hunt.escaped ? 'Escaped' : 'Taken') : race.rings ? ['Gold', 'Silver', 'Bronze', 'No medal'][result.place - 1] : PLACES[result.place - 1]}</div>
        </div>
      )}
      <p className={race.newBest ? 'best new' : 'best'}>
        {clock(race.time)}
        {race.newBest ? ' Personal best' : ` Best ${clock(race.bestTime)}`}
      </p>
      {medal && <MedalLadder times={medal.times} best={Math.max(medal.tier, medal.was) as typeof medal.tier} was={race.online ? undefined : medal.was} />}
      {medal && !race.online && medal.tier === 3 && medal.was < 3 && <p className="medal-hint">Gold. A hidden medal just showed up</p>}
      {race.hexSaved && <p className="medal-hint">Kept as your Hex record here</p>}
      {race.streak && (
        <p className="daily-done" data-new={race.streak.extended || undefined}>
          {race.streak.extended
            ? `Daily challenge done. ${race.streak.days} day streak`
            : `${race.streak.days} day streak. A new track tomorrow`}
        </p>
      )}
      {race.hunt ? (
        <p className="best">
          {race.hunt.dodged} dives dodged{race.hunt.close ? `, ${race.hunt.close} by a feather` : ''}
          {!race.hunt.escaped && `. ${race.hunt.distance.toLocaleString()} of ${race.hunt.length.toLocaleString()} m`}
        </p>
      ) : race.rings ? (
        <p className="best">
          {race.rings[0]} of {race.rings[1]} rings
        </p>
      ) : race.daily && ranking?.top.length ? (
        <Board ranking={ranking} />
      ) : (
        <ol className="order">
          {race.order.map((o, i) => (
            <li key={`${o.name}${i}`} className={o.you ? 'you' : undefined}>
              <span>{i + 1}</span>
              <span>{o.name}</span>
              <b>{clock(o.time)}</b>
              {o.id && (
                <button type="button" className="text-btn" disabled={met.includes(o.id)} onClick={pick(() => meet(o.id!))}>
                  {met.includes(o.id) ? 'Asked' : 'Add friend'}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {race.vs && <ChallengeVerdict vs={race.vs} time={race.time} />}
      {race.opened && <p className="opened">{race.opened} unlocked</p>}
      {race.sleigh && <p className="opened">Reindeer sleigh unlocked</p>}
      <div className="actions">
        <button type="button" className="cta" onClick={onNext ?? onPlay}>
          {race.online ? 'Next online race' : onNext ? 'Next race' : race.hunt ? 'Run again' : 'Race again'}
        </button>
        {onNext && (
          <button type="button" className="text-btn" onClick={onPlay}>
            Race again
          </button>
        )}
        {race.shareable && <ShareRunButton key={race.time} onShare={onShare} answer={!!race.vs} />}
        {onWatch && (
          <button type="button" className="text-btn" onClick={onWatch}>
            Watch the rest
          </button>
        )}
        <button type="button" className="text-btn" onClick={onMenu}>
          Home
        </button>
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

export function GameOverScreen({ result, ranking, onPlay, onMenu }: GameOverProps) {
  const stats: [string, string][] = [
    ['Place', PLACES[result.place - 1] ?? String(result.place)],
    ['Distance', `${Math.floor(result.distance).toLocaleString()}m`],
  ];
  if (result.thrown >= 1) stats.push(['Thrown', `${Math.round(result.thrown)}m`]);
  if (result.bestTrick) stats.push(['Best trick', result.bestTrick]);
  return (
    <div className="screen over">
      <p className="reason">{result.reason}</p>
      <div className="final">{result.score.toLocaleString()}</div>
      <p className={result.isBest ? 'best new' : 'best'}>
        {result.isBest ? 'New best!' : `Best ${result.best.toLocaleString()}`}
      </p>
      <dl className="stats">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {ranking && <Board ranking={ranking} />}
      <div className="actions">
        <button type="button" className="cta" onClick={onPlay}>
          Again
        </button>
        <button type="button" className="text-btn" onClick={onMenu}>
          Home
        </button>
      </div>
    </div>
  );
}
