import { liveStreak, type DailyState } from '../../daily';
import type { DailyJobs } from '../../jobs';
import { HEX_BY, PACE_SCALE, medalOf, medalTimes } from '../../medals';
import type { Ride } from '../../models';
import type { Ranking } from '../../ranking';
import { RIVALS } from '../../Rival';
import { swingOut, trackCenter, type Section } from '../../terrain';
import { GLIDE, HUNT, TODAY, TRACKS, clock, hoursLeft, racesWon, trackById, unlocked, type Career, type Track } from '../../tracks';
import { Board } from '../Board';
import { Fact, Head, at } from '../bits';
import { ChallengeBanner } from '../Challenge';
import { LockIcon } from '../icons';
import { Kit, Medal, TimeMedal } from '../Medal';
import { HexRecPanel, MedalLadder } from '../Medals';
import { Crumb } from './Ride';
import { RidePick } from './RidePick';

const MAP_W = 440;
const MAP_H = 84;

/** The course from above, start on the left, drawn from the same maths you ride on. */
function TrackMap({ track }: { track: Track }) {
  const at = (s: number, side = 0) =>
    [10 + (s / track.length) * (MAP_W - 20), MAP_H / 2 + (trackCenter(s, track) / Math.max(62, swingOut(track))) * (MAP_H / 2 - 12) + side * 6] as const;
  const line = (from: number, to: number, side = 0) => {
    const steps = Math.max(2, Math.round((to - from) / 14));
    // Both lanes of a split leave from and return to the middle.
    const spread = (i: number) => side * Math.min(1, i / 2, (steps - i) / 2);
    const points = Array.from({ length: steps + 1 }, (_, i) => at(from + ((to - from) * i) / steps, spread(i)));
    return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
  };
  const of = (type: Section['type']) => track.sections.filter((x) => x.type === type);
  let from = 0;
  const main = track.sections
    .filter((x) => x.type === 'split' || x.type === 'routes')
    .map((x) => {
      const part = line(from, x.s);
      from = x.s + x.len;
      return part + line(x.s, x.s + x.len, 1) + line(x.s, x.s + x.len, -1);
    })
    .join('');
  const [startX, startY] = at(0);
  const [endX, endY] = at(track.length);
  return (
    <svg className="track-map" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label={`Map of ${track.name}`}>
      {of('canyon').map((x) => (
        <path key={x.s} className="canyon" d={line(x.s, x.s + x.len)} />
      ))}
      {of('lake').map((x) => (
        <path key={x.s} className="lake" d={line(x.s, x.s + x.len)} />
      ))}
      <path d={main + line(from, track.length)} />
      {of('ice').map((x) => (
        <path key={x.s} className="ice" d={line(x.s, x.s + x.len)} />
      ))}
      {track.peaks.map((s) => (
        <path key={s} className="alert" d={`M${at(s)[0]} ${at(s)[1] - 8}l7 12h-14z`} />
      ))}
      {track.slideAt !== null && <circle className="alert" cx={at(track.slideAt)[0]} cy={at(track.slideAt)[1]} r="4.500" />}
      <circle className="gate" cx={startX} cy={startY} r="4" />
      <path className="line" d={`M${endX} ${endY - 11}V${endY + 11}`} />
    </svg>
  );
}

interface RacingProps {
  career: Career;
  selected: string;
  onSelect: (id: string) => void;
  onRace: () => void;
  onOnline: () => void;
  ride: Ride;
  onRide: (ride: Ride) => void;
  /** A friend's challenge link brought you to this track. */
  rival: { name: string; time: number } | null;
  /** Today's board, and whether it has answered yet: missing after that means offline. */
  board: Ranking | null;
  boardReady: boolean;
  daily: DailyState | null;
  jobs: DailyJobs | null;
  /** The Hex record run's ghost can race you here, and whether it is the one you race. */
  hexGhost: { open: boolean; on: boolean };
  onHexGhost: (on: boolean) => void;
}

/** Every race on one page: the ladder of tracks on the left, everything about the chosen one on the right. */
export function RacingPage({ career, selected, onSelect, onRace, onOnline, ride, onRide, rival, board, boardReady, daily, jobs, hexGhost, onHexGhost }: RacingProps) {
  const track = trackById(selected) ?? TRACKS[0]!;
  const index = TRACKS.indexOf(track);
  const today = track.id === TODAY.id;
  const result = career.results[track.id];
  const times = medalTimes(track);
  const medal = medalOf(track, result?.time);
  const streak = daily ? liveStreak(daily) : 0;

  const row = (t: Track, tag: string, locked = false) => {
    const r = career.results[t.id];
    return (
      <li key={t.id}>
        <button type="button" disabled={locked} aria-pressed={t.id === track.id} data-first={t.id === track.id || undefined} onFocus={() => t.id !== track.id && onSelect(t.id)} onClick={() => onSelect(t.id)}>
          <span className="in-row">
            <i>{tag}</i>
            <b>{t.name}</b>
            <span>{r ? (t.hunt ? '' : clock(r.time)) : ''}</span>
            {locked ? <LockIcon /> : medalTimes(t) ? <TimeMedal tier={medalOf(t, r?.time)} size={2.8} /> : <Medal place={r?.place ?? 0} size={2.8} />}
          </span>
        </button>
      </li>
    );
  };

  return (
    <>
      <Crumb title="Racing">
        {racesWon(career)} of {TRACKS.length} won
      </Crumb>
      <div className="page racing">
        <div className="ladder in" style={at(1)}>
          <ol aria-label="Races">{TRACKS.map((t, i) => row(t, String(i + 1), !unlocked(career, i)))}</ol>
          <ol aria-label="Special runs">
            {row(TODAY, 'Today')}
            {row(GLIDE, 'Glide')}
            {row(HUNT, 'Hunt')}
          </ol>
        </div>

        <div className="sheet side in right" style={at(2)}>
          <div className="scroll" key={track.id}>
            <div className="title split">
              <div>
                <h2>{track.name}</h2>
                <p>{track.about}</p>
              </div>
              <dl className="facts">
                <Fact name="Distance">{(track.length / 1000).toFixed(1)} km</Fact>
                <Fact name={track.hunt ? 'Best medal' : 'Your best'}>{!result ? 'Not raced' : track.hunt ? (['Gold', 'Silver', 'Bronze', 'None'][result.place - 1] ?? 'None') : clock(result.time)}</Fact>
                {today ? <Fact name="Next track in">{hoursLeft()} h</Fact> : result && index >= 0 && <Fact name="Best place">{['1st', '2nd', '3rd', '4th'][result.place - 1]}</Fact>}
              </dl>
            </div>
            {rival && <ChallengeBanner name={rival.name} time={rival.time} />}
            <TrackMap track={track} />
            {times && (
              <section>
                <Head note={medal === 3 ? 'Something is faster than gold' : undefined}>Medals</Head>
                <MedalLadder times={times} best={medal} />
                {hexGhost.open && (
                  <button type="button" className="link" aria-pressed={hexGhost.on} onClick={() => onHexGhost(!hexGhost.on)}>
                    {hexGhost.on ? `Racing ${HEX_BY}'s Hex ghost` : `Race ${HEX_BY}'s Hex ghost`}
                  </button>
                )}
              </section>
            )}
            {index >= 0 && (
              <section>
                <Head>Rivals</Head>
                <ul className="rivals">
                  {RIVALS.map((r, i) => (
                    <li key={r.name}>
                      <Kit outfit={r.outfit} />
                      <span>
                        {r.name}
                        <small>{clock(track.pace[i]! * PACE_SCALE)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {today && (
              <section>
                <Head note={streak ? `${streak} day streak` : undefined}>{board?.rank ? `You are #${board.rank.toLocaleString()} today` : 'Best today'}</Head>
                <Board ranking={board} empty="Nobody has finished it yet today. Be the first" offline={boardReady ? 'Leaderboard is offline here. Your best time stays on this device' : undefined} />
              </section>
            )}
            <section>
              <Head>Ride</Head>
              <RidePick ride={ride} onRide={onRide} wins={racesWon(career)} />
            </section>
            {jobs && !today && jobs.jobs.some((j) => j.done < j.goal) && (
              <p className="note">
                Today's job: {jobs.jobs.find((j) => j.done < j.goal)!.text.toLowerCase()} ({jobs.jobs.find((j) => j.done < j.goal)!.done}/{jobs.jobs.find((j) => j.done < j.goal)!.goal})
              </p>
            )}
            <HexRecPanel />
          </div>
          <div className="go">
            <button type="button" className="cta" onClick={onRace}>
              {track.flying ? 'Jump' : track.hunt ? 'Run' : 'Race'}
            </button>
            <button type="button" className="link" onClick={onOnline}>
              Race online
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
