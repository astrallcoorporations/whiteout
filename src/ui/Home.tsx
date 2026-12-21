import { HATS } from '../Flight';
import { JACKETS } from '../models';
import type { DailyJobs } from '../jobs';
import type { Wardrobe } from './mode';
import { useState, type MouseEvent } from 'react';
import { OUTFITS, type Ride } from '../models';
import type { Ranking } from '../ranking';
import { Board } from './Board';
import { trackCenter, type Section } from '../terrain';
import { GLIDE, HUNT, SLEIGH_WINS, TODAY, TRACKS, clock, hoursLeft, racesWon, sleighOpen, starsOf, trackById, unlocked, type Career, type Track } from '../tracks';
import { RIVALS } from '../Rival';
import { Face, Stars } from './Medal';
import { Settings, type SettingsProps } from './Settings';
import { ChallengeBanner } from './Challenge';

const RIDES: [Ride, string][] = [
  ['skis', 'Skis'],
  ['sledge', 'Sledge'],
  ['sleigh', 'Sleigh'],
];

/** Drop focus, or Space and Enter would press the button again instead of driving the game. */
export const pick = (act: () => void) => (e: MouseEvent<HTMLElement>) => {
  e.currentTarget.blur();
  act();
};

type View = 'events' | 'wardrobe' | 'options';

/** The tabs across the top, as in Steep's menus. */
const VIEWS: [View, string][] = [
  ['events', 'Events'],
  ['wardrobe', 'Wardrobe'],
  ['options', 'Options'],
];

const MAP_W = 440;
const MAP_H = 92;

/** The course from above, start on the left, drawn from the same maths you ride on. */
function TrackMap({ track }: { track: Track }) {
  const at = (s: number, side = 0) =>
    [10 + (s / track.length) * (MAP_W - 20), MAP_H / 2 + (trackCenter(s, track) / 62) * (MAP_H / 2 - 12) + side * 7] as const;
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
  const [endX, endY] = at(track.length);
  return (
    <svg className="track-map" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label={`Map of ${track.name}`}>
      {of('canyon').map((x) => (
        <path key={x.s} className="canyon" d={line(x.s, x.s + x.len)} />
      ))}
      <path className="road" d={main + line(from, track.length)} />
      <path d={main + line(from, track.length)} />
      {of('ice').map((x) => (
        <path key={x.s} className="ice" d={line(x.s, x.s + x.len)} />
      ))}
      {track.peaks.map((s) => (
        <path key={s} className="alert" d={`M${at(s)[0]} ${at(s)[1] - 10}l9 15h-18z`} />
      ))}
      {track.slideAt !== null && <circle className="alert" cx={at(track.slideAt)[0]} cy={at(track.slideAt)[1]} r="6.5" />}
      <path className="line" d={`M${endX} ${endY - 12}V${endY + 12}`} />
    </svg>
  );
}

interface HomeProps extends SettingsProps {
  ride: Ride;
  onRide: (ride: Ride) => void;
  outfit: number;
  onOutfit: (index: number) => void;
  wardrobe: Wardrobe;
  onWardrobe: (w: Wardrobe) => void;
  career: Career;
  selected: string;
  /** A friend's challenge link brought you to this track. */
  rival?: { name: string; time: number } | null;
  onSelect: (id: string) => void;
  onStep: (by: 1 | -1) => void;
  onPlay: () => void;
  onOnline: () => void;
  jobs: DailyJobs | null;
  /** Today's leaders, for the events ranked against everyone. */
  ranking: Ranking | null;
}

/** One race at a time over the live mountain: its name, its shape, and a big button. */
export function HomeScreen({ ride, onRide, outfit, onOutfit, wardrobe, onWardrobe, career, selected, onSelect, onStep, onPlay, onOnline, jobs, ranking, rival, ...settings }: HomeProps) {
  const [view, setView] = useState<View>('events');
  const open = view === 'options';
  const dressing = view === 'wardrobe';
  const track = trackById(selected);
  const stars = starsOf(career) + (jobs?.stars ?? 0);
  const next = OUTFITS.find((o) => o.stars > stars);
  const daily = selected === TODAY.id;
  const result = career.results[selected];
  const index = TRACKS.findIndex((t) => t.id === selected);
  const gliding = selected === GLIDE.id;
  const hunted = selected === HUNT.id;
  const kind = index >= 0 ? 'Race' : gliding ? 'Gliding' : hunted ? 'Eagle chase' : selected.startsWith('daily-') ? 'Daily race' : 'Endless';
  const won = (id: string) => Math.max(0, 4 - (career.results[id]?.place ?? 4));
  return (
    <div className="screen home">
      <header className="topbar">
        <h1>Talonfall</h1>
        <nav className="top-tabs" role="tablist" aria-label="Menu">
          {VIEWS.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={pick(() => setView(id))}>
              {name}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={false} onClick={pick(onOnline)}>
            Online
          </button>
        </nav>
        <p className="top-stars">
          <Stars count={1} size={24} of={1} /> <b>{stars}</b>
        </p>
      </header>

      {open ? (
        <Settings {...settings} heading="Options" />
      ) : dressing ? (
        <main className="wardrobe">
          <h2>Wardrobe</h2>
          <h3>Colours</h3>
            <div className="outfits" role="group" aria-label="Outfit">
              {OUTFITS.map((o, i) => (
                <button
                  key={o.name}
                  type="button"
                  disabled={o.stars > stars}
                  aria-pressed={outfit === i}
                  aria-label={o.stars > stars ? `${o.name}, needs ${o.stars} stars` : o.name}
                  onClick={pick(() => onOutfit(i))}
                >
                  <Face outfit={o} />
                </button>
              ))}
            </div>
          {([['Jacket', JACKETS, 'jacket'], ['Headgear', HATS, 'hat']] as const).map(([name, list, key]) => (
            <div key={key}>
              <h3>{name}</h3>
              <div className="picks" role="group" aria-label={name}>
                {list.map((x, i) => (
                  <button key={x.name} type="button" disabled={x.stars > stars} aria-pressed={wardrobe[key] === i} onClick={pick(() => onWardrobe({ ...wardrobe, [key]: i }))}>
                    {x.name}
                    {x.stars > stars && <small>{x.stars} stars</small>}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="cta" onClick={pick(() => setView('events'))}>
            Done
          </button>
        </main>
      ) : (
        <main className="events">
          <ol className="event-list" aria-label="Events">
            {TRACKS.map((t, i) => (
              <li key={t.id}>
                <button type="button" disabled={!unlocked(career, i)} aria-pressed={t.id === selected} onClick={pick(() => onSelect(t.id))}>
                  <span className="n">{i + 1}</span>
                  <span className="name">{unlocked(career, i) ? t.name : 'Locked'}</span>
                  <Stars count={won(t.id)} size={15} />
                </button>
              </li>
            ))}
            {([[TODAY.id, 'Daily', TODAY.name], [GLIDE.id, 'Glide', GLIDE.name], [HUNT.id, 'Eagle', HUNT.name], ['outrun', 'Endless', 'Outrun']] as const).map(([id, tag, name]) => (
              <li key={id}>
                <button type="button" className="special" aria-pressed={selected === id} onClick={pick(() => onSelect(id))}>
                  <span className="n">{tag}</span>
                  <span className="name">{name}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="event-side">
          <div className="select">
            <button type="button" className="turn" aria-label="Previous race" onClick={pick(() => onStep(-1))}>
              <svg viewBox="0 0 30 60" aria-hidden="true">
                <path d="M30 0v60L0 30z" />
              </svg>
            </button>

            <section className="panel">
              <div className="match" key={selected}>
                <div className="match-name">
                  <p>
                    {kind} {index >= 0 && <b>{index + 1}</b>}
                  </p>
                  <h2>{track?.name ?? 'Outrun'}</h2>
                  <p className="about">{track?.about ?? 'No finish line. The avalanche is right behind you'}</p>
                </div>
                {rival && <ChallengeBanner name={rival.name} time={rival.time} />}
                <div className="match-best">
                  {index >= 0 && <Stars count={won(selected)} size={34} />}
                  {daily && <p>New track in {hoursLeft()} h</p>}
                  {track && (
                    <p>
                      Best time <b>{result ? clock(result.time) : '-:--'}</b>
                    </p>
                  )}
                  {track && (
                    <p>
                      Distance <b>{(track.length / 1000).toFixed(1)} km</b>
                    </p>
                  )}
                </div>
                {track && <TrackMap track={track} />}
                {gliding && result && <p>Best medal {['Gold', 'Silver', 'Bronze', 'None yet'][result.place - 1]}</p>}
                {hunted && result && <p>{result.place === 1 ? 'Got away' : 'Best medal'} {['Gold', 'Silver', 'Bronze', 'None yet'][result.place - 1]}</p>}
                {(daily || !track) && <Board ranking={ranking} />}
                {index >= 0 && (
                  <div className="versus">
                    <b>VS.</b>
                    {RIVALS.map((r, i) => (
                      <figure key={r.name}>
                        <Face outfit={r.outfit} />
                        <figcaption>
                          {r.name} <span>{Math.round(track!.pace[i]!)}s</span>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <button type="button" className="turn next" aria-label="Next race" onClick={pick(() => onStep(1))}>
              <svg viewBox="0 0 30 60" aria-hidden="true">
                <path d="M0 0v60l30-30z" />
              </svg>
            </button>
          </div>

          <div className="tiles" role="group" aria-label="Races">
            {TRACKS.map((t, i) => (
              <button key={t.id} type="button" disabled={!unlocked(career, i)} aria-pressed={t.id === selected} aria-label={`${t.name}, ${won(t.id)} stars`} onClick={pick(() => onSelect(t.id))}>
                {i + 1}
                <Stars count={won(t.id)} size={11} />
              </button>
            ))}
            <button type="button" className="word" aria-pressed={daily} onClick={pick(() => onSelect(TODAY.id))}>
              Today
            </button>
            <button type="button" className="word" aria-pressed={gliding} onClick={pick(() => onSelect(GLIDE.id))}>
              Glide
            </button>
            <button type="button" className="word" aria-pressed={hunted} onClick={pick(() => onSelect(HUNT.id))}>
              Eagle
            </button>
            <button type="button" className="word" aria-pressed={!track} onClick={pick(() => onSelect('outrun'))}>
              Endless
            </button>
          </div>

          {jobs && (
            <ul className="jobs" aria-label="Today's jobs">
              {jobs.jobs.filter((j) => j.done < j.goal).map((j) => (
                <li key={j.kind} data-done={j.done >= j.goal || undefined}>
                  <span>{j.text}</span>
                  <b>{j.done >= j.goal ? 'Done' : `${j.done}/${j.goal}`}</b>
                </li>
              ))}
              {jobs.jobs.every((j) => j.done >= j.goal) ? <li className="streak">All jobs done. {jobs.streak} day streak</li> : jobs.streak > 0 && <li className="streak">{jobs.streak} day streak</li>}
            </ul>
          )}

          <div className="kit">
            <div className="rides" role="group" aria-label="Ride">
              {RIDES.map(([id, name]) => {
                // The sleigh waits behind race wins.
                const locked = id === 'sleigh' && !sleighOpen(career);
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={locked}
                    aria-pressed={ride === id}
                    aria-label={locked ? `${name}, win ${SLEIGH_WINS} races to unlock. ${racesWon(career)} won` : name}
                    onClick={pick(() => onRide(id))}
                  >
                    {name}
                    {locked && <small>{racesWon(career)}/{SLEIGH_WINS} wins</small>}
                  </button>
                );
              })}
            </div>
            <button type="button" className="text-btn" onClick={pick(() => setView('wardrobe'))}>
              Wardrobe
            </button>
            <button type="button" className="cta" onClick={onPlay}>
              {gliding ? 'Jump' : hunted ? 'Run' : track ? 'Race' : 'Run'}
            </button>
            <button type="button" className="text-btn online" onClick={pick(onOnline)}>
              Race online
            </button>
          </div>
          </div>
        </main>
      )}

      <footer>
        <p className="keys">
          <kbd>Enter</kbd> Race <kbd>W</kbd>
          <kbd>S</kbd> Choose <kbd>A</kbd>
          <kbd>D</kbd> Change ride
        </p>
        <p>
          <Stars count={1} size={20} of={1} /> <b>{stars}</b> stars
          {next ? `. ${next.name} outfit at ${next.stars}` : ''}
        </p>
      </footer>
    </div>
  );
}
