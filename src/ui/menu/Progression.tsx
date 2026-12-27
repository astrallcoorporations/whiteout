import { CHALLENGES, type Progress } from '../../alpine/types';
import { liveStreak, type DailyState } from '../../daily';
import { jobCount, liveJobStreak, type DailyJobs } from '../../jobs';
import { TIER_NAMES, medalOf } from '../../medals';
import { GLIDE, HUNT, TODAY, TRACKS, clock, racesWon, type Career, type Track } from '../../tracks';
import { Fact, Head, at } from '../bits';
import { StarIcon } from '../icons';
import { Medal, TimeMedal } from '../Medal';
import { countUp, useNode } from '../node';
import { Crumb } from './Ride';

const km = (metres: number) => (metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`);

interface ProgressionProps {
  progress: Progress;
  career: Career;
  jobs: DailyJobs | null;
  daily: DailyState | null;
  stars: number;
}

/** How far you have come: your level, everything you have won, and what is left of today. */
export function ProgressionPage({ progress: p, career, jobs, daily, stars }: ProgressionProps) {
  const level = useNode<HTMLElement>((el) => countUp(el, p.level, (n) => String(Math.round(n)), 700), [p.level]);
  const special = (t: Track, name: string) => {
    const r = career.results[t.id];
    return (
      <li key={t.id}>
        <Medal place={r?.place ?? 0} size={3.4} />
        <b>{name}</b>
        <span>{r ? (['Gold', 'Silver', 'Bronze'][r.place - 1] ?? 'Finished') : 'Not yet'}</span>
      </li>
    );
  };
  return (
    <>
      <Crumb title="Progression">
        {racesWon(career)} races won, {stars} stars
      </Crumb>
      <div className="page two">
        <div className="sheet in" style={at(1)}>
          <div className="scroll">
            <div className="level">
              <small>Level</small>
              <b ref={level} />
              <div>
                <span className="bar">
                  <i className="fill" style={{ transform: `scaleX(${p.into})` }} />
                </span>
                <p>
                  {Math.round(p.xp).toLocaleString()} <small>
                    XP, {Math.round(p.next).toLocaleString()} to level {p.level + 1}
                  </small>
                </p>
              </div>
            </div>
            <section>
              <Head>On the mountain</Head>
              <dl className="facts grid">
                <Fact name="Runs">{p.runs.toLocaleString()}</Fact>
                <Fact name="Ridden">{km(p.distance)}</Fact>
                <Fact name="Descended">{km(p.descent)}</Fact>
                <Fact name="Top speed">{Math.round(p.topSpeed)} km/h</Fact>
                <Fact name="Biggest air">{p.biggestAir.toFixed(1)} s</Fact>
                <Fact name="Best trick">{p.bestTrick || 'None yet'}</Fact>
                <Fact name="Freestyle best">{p.freestyle ? p.freestyle.toLocaleString() : 'None yet'}</Fact>
                <Fact name="Endless best">{p.endless ? km(p.endless) : 'None yet'}</Fact>
              </dl>
            </section>
            {jobs && (
              <section>
                <Head note={liveJobStreak(jobs) ? `${liveJobStreak(jobs)} day streak` : 'All three earn a star'}>Today's jobs</Head>
                <ul className="jobs">
                  {jobs.jobs.map((j) => (
                    <li key={j.kind} data-done={j.done >= j.goal || undefined}>
                      <span>{j.text}</span>
                      <b>{jobCount(j)}</b>
                      <span className="bar">
                        <i style={{ transform: `scaleX(${Math.min(1, j.done / j.goal)})` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
        <div className="sheet in right" style={at(2)}>
          <div className="scroll">
            <section>
              <Head
                note={
                  <span className="stars">
                    <StarIcon /> {stars}
                  </span>
                }
              >
                Race medals
              </Head>
              <ul className="shelf">
                {TRACKS.map((t) => {
                  const r = career.results[t.id];
                  const tier = medalOf(t, r?.time);
                  return (
                    <li key={t.id} title={TIER_NAMES[tier]}>
                      <TimeMedal tier={tier} size={3.4} />
                      <b>{t.name}</b>
                      <span>{r ? clock(r.time) : 'Not raced'}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section>
              <Head>Challenge medals</Head>
              <ul className="shelf">
                {CHALLENGES.map((c) => (
                  <li key={c.id}>
                    <TimeMedal tier={p.medals[c.id] ?? 0} size={3.4} />
                    <b>{c.name}</b>
                    <span>{['Not yet', 'Bronze', 'Silver', 'Gold'][p.medals[c.id] ?? 0]}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <Head note={daily && daily.longest > 0 ? `Longest streak ${daily.longest} days` : undefined}>Special runs</Head>
              <ul className="shelf">
                <li>
                  <TimeMedal tier={medalOf(TODAY, career.results[TODAY.id]?.time)} size={3.4} />
                  <b>{TODAY.name}</b>
                  <span>{daily && liveStreak(daily) ? `${liveStreak(daily)} day streak` : 'Today'}</span>
                </li>
                {special(GLIDE, GLIDE.name)}
                {special(HUNT, HUNT.name)}
              </ul>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
