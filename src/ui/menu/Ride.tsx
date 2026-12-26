import { type ReactNode } from 'react';
import { CHALLENGES, REGIONS, type AlpineRide, type ChallengeInfo, type Progress, type Region } from '../../alpine/types';
import type { Ride } from '../../models';
import type { Ranking } from '../../ranking';
import { clock } from '../../tracks';
import { Board } from '../Board';
import { Fact, Head, Seg, Tiles, at } from '../bits';
import { EndlessIcon, SkisIcon, SledgeIcon } from '../icons';
import { TimeMedal } from '../Medal';
import { INTENSITIES, LIGHTS, type MountainPrefs } from '../mode';
import { RidePick } from './RidePick';

type Change = (p: Partial<MountainPrefs>) => void;

const m = (n: number) => `${Math.round(n).toLocaleString()} m`;
const regionOf = (id: string) => REGIONS.find((r) => r.id === id) ?? REGIONS[0]!;

/** What a challenge is scored in, written out. */
export const goalText = (c: ChallengeInfo, value: number) => (c.kind === 'gates' ? clock(value) : `${value.toLocaleString()} pts`);

export const Crumb = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="crumb in">
    <h2>{title}</h2>
    <p>{children}</p>
  </div>
);

// --- The ridge ---------------------------------------------------------------------------------

const RIDGE_W = 430;
const RIDGE_H = 88;
const FLOOR = 550; // metres: the lake every run ends at
const TOP = 2480;
/** Left to right up the mountain, with the knuckles between the five drop ins. */
const RIDGE: [number, number, Region['id']?][] = [
  [0, 640], [34, 760], [52, 1030, 'ski-resort'], [82, 960], [112, 1290], [138, 1450, 'forest-run'], [160, 1360], [186, 1690], [214, 1850, 'backcountry'],
  [236, 1720], [262, 1980], [286, 2090, 'alpine-peaks'], [306, 1930], [330, 2190], [352, 2330, 'the-summit'], [376, 1960], [394, 1720], [412, 1320], [430, 1100],
];
const up = (metres: number) => RIDGE_H - 8 - ((metres - FLOOR) / (TOP - FLOOR)) * (RIDGE_H - 26);

/** The mountain from the side, true to height, with the five places a run can start. */
function Ridge({ region }: { region: Region }) {
  const line = RIDGE.map(([x, y]) => `${x} ${up(y).toFixed(1)}`).join('L');
  const [x, y] = RIDGE.find((p) => p[2] === region.id)!;
  return (
    <svg className="ridge" viewBox={`0 0 ${RIDGE_W} ${RIDGE_H}`} role="img" aria-label={`${region.name} starts at ${region.altitude} metres`}>
      <path className="rock" d={`M${line}V${RIDGE_H}H0Z`} />
      <path className="crest" d={`M${line}`} />
      {RIDGE.map(([px, py, id]) => id && <circle key={id} cx={px} cy={up(py)} r="2.6" />)}
      <path className="fall" d={`M${x} ${up(y)}V${RIDGE_H}`} />
      <circle className="here" cx={x} cy={up(y)} r="5.500" />
      <text x={x < 60 ? x : x - 12} y={up(y) - 10} textAnchor={x < 60 ? 'start' : 'end'}>
        {m(region.altitude)}
      </text>
    </svg>
  );
}

const VEHICLES: { id: AlpineRide; name: string; icon: ReactNode }[] = [
  { id: 'skis', name: 'Skis', icon: <SkisIcon /> },
  { id: 'sledge', name: 'Sledge', icon: <SledgeIcon /> },
];

export function LightPick({ prefs, onChange }: { prefs: MountainPrefs; onChange: Change }) {
  return (
    <section>
      <Head>Light</Head>
      <Tiles label="Light" value={prefs.light} onPick={(light) => onChange({ light })} options={LIGHTS.map(([id, name]) => ({ id, name, image: `./ui/light-${id}.webp` }))} />
    </section>
  );
}

const VehiclePick = ({ prefs, onChange }: { prefs: MountainPrefs; onChange: Change }) => (
  <section>
    <Head>Vehicle</Head>
    <Seg label="Vehicle" value={prefs.ride} onPick={(ride) => onChange({ ride })} options={VEHICLES} />
  </section>
);

const IntensityPick = ({ prefs, onChange }: { prefs: MountainPrefs; onChange: Change }) => (
  <section>
    <Head>Intensity</Head>
    <Seg label="Intensity" value={prefs.intensity} onPick={(intensity) => onChange({ intensity })} options={INTENSITIES.map(([id, name]) => ({ id, name }))} />
  </section>
);

interface RideProps {
  prefs: MountainPrefs;
  onChange: Change;
  progress: Progress;
}

/** Free ride and freestyle: pick a place on the mountain, set the day, and drop in. */
export function RegionPage({ kind, prefs, onChange, progress, onGo }: RideProps & { kind: 'freeride' | 'freestyle'; onGo: () => void }) {
  const region = regionOf(prefs.region);
  return (
    <>
      <Crumb title={kind === 'freeride' ? 'Free Ride' : 'Freestyle'}>{kind === 'freeride' ? 'Choose where to drop in' : 'Choose where to throw down'}</Crumb>
      <div className="cards" role="group" aria-label="Region">
        {REGIONS.map((r) => (
          <button key={r.id} type="button" className="card in" aria-pressed={region.id === r.id} data-lit={region.id === r.id || undefined} data-first={region.id === r.id || undefined} onFocus={() => region.id !== r.id && onChange({ region: r.id })} onClick={() => onChange({ region: r.id })}>
            <span className="face">
              <img src={`./ui/region-${r.id}.webp`} alt="" draggable={false} />
            </span>
            <span className="edge" />
            <span className="num">
              {r.altitude.toLocaleString()}
              <small>metres</small>
            </span>
            <span className="words">
              <b>{r.name}</b>
              <small>{r.about}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="page">
        <div className="sheet side in right" style={at(2)}>
          <div className="scroll">
            <div className="title split">
              <h2>{region.name}</h2>
              <dl className="facts">
                {kind === 'freeride' ? <Fact name="Descent">{m(region.drop)}</Fact> : <Fact name="Your best">{progress.freestyle ? progress.freestyle.toLocaleString() : 'None yet'}</Fact>}
              </dl>
            </div>
            <Ridge region={region} />
            <LightPick prefs={prefs} onChange={onChange} />
            <IntensityPick prefs={prefs} onChange={onChange} />
            <VehiclePick prefs={prefs} onChange={onChange} />
          </div>
          <button type="button" className="cta" onClick={onGo}>
            Drop in
          </button>
        </div>
      </div>
    </>
  );
}

/** Five set pieces, each with three times or scores to beat. */
export function ChallengesPage({ prefs, onChange, progress, chosen, onChoose, onGo }: RideProps & { chosen: string; onChoose: (id: string) => void; onGo: () => void }) {
  const c = CHALLENGES.find((x) => x.id === chosen) ?? CHALLENGES[0]!;
  const got = progress.medals[c.id] ?? 0;
  return (
    <>
      <Crumb title="Challenges">Five tests, three medals each</Crumb>
      <div className="cards" role="group" aria-label="Challenge">
        {CHALLENGES.map((x) => (
          <button key={x.id} type="button" className="card in" aria-pressed={c.id === x.id} data-lit={c.id === x.id || undefined} data-first={c.id === x.id || undefined} onFocus={() => c.id !== x.id && onChoose(x.id)} onClick={() => onChoose(x.id)}>
            <span className="face">
              <img src={`./ui/region-${x.region}.webp`} alt="" draggable={false} />
            </span>
            <span className="edge" />
            <span className="num">
              <TimeMedal tier={progress.medals[x.id] ?? 0} size={5} />
            </span>
            <span className="words">
              <b>{x.name}</b>
              <small>{x.about}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="page">
        <div className="sheet side in right" style={at(2)}>
          <div className="scroll">
            <div className="title">
              <h2>{c.name}</h2>
              <p>
                {c.about}. {regionOf(c.region).name}
              </p>
            </div>
            <section>
              <Head>Medals</Head>
              <ol className="goals">
                {([3, 2, 1] as const).map((tier) => (
                  <li key={tier} data-got={got >= tier || undefined}>
                    <TimeMedal tier={tier} size={3.6} />
                    <span>{['', 'Bronze', 'Silver', 'Gold'][tier]}</span>
                    <b>{goalText(c, c.medals[tier - 1]!)}</b>
                  </li>
                ))}
              </ol>
            </section>
            <LightPick prefs={prefs} onChange={onChange} />
            <VehiclePick prefs={prefs} onChange={onChange} />
          </div>
          <button type="button" className="cta" onClick={onGo}>
            Start
          </button>
        </div>
      </div>
    </>
  );
}

export type EndlessKind = 'mountain' | 'outrun';

interface EndlessProps extends RideProps {
  kind: EndlessKind;
  onKind: (kind: EndlessKind) => void;
  onGo: () => void;
  onRun: () => void;
  /** Today's distances on the classic run. */
  board: Ranking | null;
  ride: Ride;
  onRide: (ride: Ride) => void;
  wins: number;
}

const KINDS: [EndlessKind, string, string, string][] = [
  ['mountain', 'Open Mountain', 'Your own line, the slide behind you', './ui/card-endless.webp'],
  ['outrun', 'Outrun', 'The avalanche is right behind you', './ui/region-backcountry.webp'],
];

/** Two ways to never stop: the open mountain, and the classic run ahead of the slide. */
export function EndlessPage({ kind, onKind, prefs, onChange, progress, onGo, onRun, board, ride, onRide, wins }: EndlessProps) {
  const region = regionOf(prefs.region);
  return (
    <>
      <Crumb title="Endless">How far can you go?</Crumb>
      <div className="cards" role="group" aria-label="Endless run">
        {KINDS.map(([id, name, about, image]) => (
          <button key={id} type="button" className="card in" aria-pressed={kind === id} data-lit={kind === id || undefined} data-first={kind === id || undefined} onFocus={() => kind !== id && onKind(id)} onClick={() => onKind(id)}>
            <span className="face">
              <img src={image} alt="" draggable={false} />
            </span>
            <span className="edge" />
            <EndlessIcon />
            <span className="words">
              <b>{name}</b>
              <small>{about}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="page">
        <div className="sheet side in right" style={at(2)} key={kind}>
          {kind === 'mountain' ? (
            <>
              <div className="scroll">
                <div className="title split">
                  <h2>Open Mountain</h2>
                  <dl className="facts">
                    <Fact name="Your best">{progress.endless ? m(progress.endless) : 'None yet'}</Fact>
                  </dl>
                </div>
                <section>
                  <Head note={m(region.altitude)}>Start from</Head>
                  <Tiles label="Start from" value={prefs.region} onPick={(id) => onChange({ region: id })} options={REGIONS.map((r) => ({ id: r.id, name: r.name, image: `./ui/region-${r.id}.webp` }))} />
                </section>
                <LightPick prefs={prefs} onChange={onChange} />
                <IntensityPick prefs={prefs} onChange={onChange} />
                <VehiclePick prefs={prefs} onChange={onChange} />
              </div>
              <button type="button" className="cta" onClick={onGo}>
                Drop in
              </button>
            </>
          ) : (
            <>
              <div className="scroll">
                <div className="title">
                  <h2>Outrun</h2>
                  <p>No finish line. Tricks score, distance scores, and the snow never stops coming</p>
                </div>
                <section>
                  <Head>Ride</Head>
                  <RidePick ride={ride} onRide={onRide} wins={wins} />
                </section>
                <section>
                  <Head note={board?.rank ? `You are #${board.rank.toLocaleString()}` : undefined}>Today</Head>
                  <Board ranking={board} empty="Nobody has run it yet today" offline="Leaderboard is offline here. Your best stays on this device" />
                </section>
              </div>
              <button type="button" className="cta" onClick={onRun}>
                Run
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
