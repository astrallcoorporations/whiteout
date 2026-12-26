import { useState } from 'react';
import { gatesOf, medalTimesOf, problemWith, type CustomMap } from '../../alpine/custom';
import { REGIONS, type AlpineRide, type Light, type Progress, type Region } from '../../alpine/types';
import type { Posted, Reason } from '../../community';
import { clock } from '../../tracks';
import { Fact, Head, Seg, at } from '../bits';
import { BinIcon, FlagIcon, HeartIcon, LinkIcon, PlusIcon, SkisIcon, SledgeIcon } from '../icons';
import { TimeMedal } from '../Medal';
import { LIGHTS, type MountainPrefs } from '../mode';
import { Plan } from '../Plan';
import { MAX_DRAFTS, useShelf, type Draft, type View } from '../shelf';
import { Crumb, LightPick } from './Ride';
import './community.css';

/** The nearest of the five places on the mountain, for a picture of roughly where this is. */
export const placeOf = (map: CustomMap) => {
  const z = map.start.z;
  return REGIONS.find((r) => r.id === (z > 2000 ? 'the-summit' : z > 1600 ? 'alpine-peaks' : z > 900 ? 'backcountry' : z > -300 ? 'forest-run' : 'ski-resort'))!;
};
const lightOf = (map: CustomMap) => LIGHTS.find(([id]) => id === map.light)?.[1] ?? '';
const count = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const many = (n: number, what: string) => `${count(n)} ${what}${n === 1 ? '' : 's'}`;
const jumps = (map: CustomMap) => map.pieces.filter((p) => p.kind === 'jump').length;
const metres = (map: CustomMap) => {
  let far = 0;
  let from: { x: number; z: number } = map.start;
  for (const g of gatesOf(map)) {
    far += Math.hypot(g.x - from.x, g.z - from.z);
    from = g;
  }
  return Math.round(far / 10) * 10;
};

const VIEWS: { id: View; name: string }[] = [
  { id: 'recent', name: 'New' },
  { id: 'mostLiked', name: 'Most liked' },
  { id: 'mostUsed', name: 'Most ridden' },
  { id: 'mine', name: 'My maps' },
];
const REASONS: { id: Reason; name: string }[] = [
  { id: 'inappropriate', name: 'Rude' },
  { id: 'spam', name: 'Spam' },
  { id: 'harassment', name: 'Bullying' },
  { id: 'other', name: 'Broken' },
];

interface CommunityProps {
  progress: Progress;
  ride: AlpineRide;
  onRide: (ride: AlpineRide) => void;
  onPlay: (p: Posted) => void;
  onNew: () => void;
  onBuild: (d: Draft) => void;
  onShare: (p: { id: string; name: string }) => Promise<string>;
}

function Tile({ map, by, chosen, first, likes, plays, liked, state, onPick, onOpen, i }: { map: CustomMap; by: string; chosen: boolean; first: boolean; likes?: number; plays?: number; liked?: boolean; state?: string; onPick: () => void; onOpen: () => void; i: number }) {
  return (
    <button type="button" className="maptile in" style={at(Math.min(i, 8))} aria-pressed={chosen} data-first={first || undefined} onFocus={() => !chosen && onPick()} onClick={() => (chosen ? undefined : onPick())} onDoubleClick={onOpen}>
      <span className="pic" data-light={map.light}>
        <img src={`./ui/region-${placeOf(map).id}.webp`} alt="" draggable={false} />
        <Plan map={map} />
      </span>
      <b>{map.name}</b>
      <span className="by">
        <small>{by}</small>
        {state ? (
          <small className="state">{state}</small>
        ) : (
          <>
            {!!plays && (
              <small className="n">
                <FlagIcon />
                {count(plays)}
              </small>
            )}
            {!!likes && (
              <small className="n" data-on={liked || undefined}>
                <HeartIcon />
                {count(likes)}
              </small>
            )}
          </>
        )}
      </span>
    </button>
  );
}

/** Maps made by players: ride them, like them, and make your own. */
export function CommunityPage({ progress, ride, onRide, onPlay, onNew, onBuild, onShare }: CommunityProps) {
  const shelf = useShelf();
  const mine = shelf.view === 'mine';
  const list = mine ? [] : shelf.list;
  const draft = mine ? (shelf.drafts.find((d) => d.id === shelf.chosen) ?? shelf.drafts[0]) : undefined;
  const posted = mine ? undefined : (list.find((p) => p.id === shelf.chosen) ?? list[0]);
  const full = shelf.drafts.length >= MAX_DRAFTS;
  return (
    <>
      <Crumb title="Community">Maps made by players</Crumb>
      <div className="page community">
        <div className="sheet gallery in" style={at(1)}>
          <div className="top">
            <Seg label="Which maps" value={shelf.view} onPick={(v) => shelf.show(v)} options={VIEWS} />
            <button type="button" className="btn make" disabled={full} onClick={onNew}>
              <PlusIcon />
              Make a map
            </button>
          </div>
          <div className="scroll">
            {mine ? (
              shelf.drafts.length > 0 ? (
                <div className="grid">
                  {shelf.drafts.map((d, i) => {
                    const live = shelf.own.find((p) => p.id === d.posted);
                    return <Tile key={d.id} i={i} map={d.map} by={`${gatesOf(d.map).length} gates`} chosen={d === draft} first={d === draft} state={live?.held ? 'On hold' : d.posted ? (live ? `${many(live.likes, 'like')}` : 'Posted') : d.map.time ? 'Ready to post' : 'Draft'} onPick={() => shelf.pick(d.id)} onOpen={() => onBuild(d)} />;
                  })}
                </div>
              ) : (
                <div className="blank">
                  <h3>Nothing on your shelf yet</h3>
                  <p>Pick a place on the mountain, pile up some snow, ride it once, and post it for everybody.</p>
                  <button type="button" className="cta" data-first onClick={onNew}>
                    Make a map
                  </button>
                </div>
              )
            ) : (
              <>
                <div className="grid">
                  {list.map((p, i) => (
                    <Tile key={p.id} i={i} map={p.map} by={p.by} likes={p.likes} plays={p.plays} liked={p.liked} chosen={p === posted} first={p === posted} onPick={() => shelf.pick(p.id)} onOpen={() => onPlay(p)} />
                  ))}
                </div>
                {shelf.failed && (
                  <p className="note" role="status">
                    Players' maps could not be reached.{' '}
                    <button type="button" className="link" onClick={() => void shelf.browse()}>
                      Try again
                    </button>
                  </p>
                )}
                {!shelf.failed && !shelf.busy && !shelf.found.length && !shelf.note && <p className="note">No player has posted a map yet. Be the first</p>}
                {shelf.next && !shelf.failed && (
                  <button type="button" className="btn" disabled={shelf.busy} onClick={() => void shelf.browse(true)}>
                    More maps
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="sheet side in right" style={at(2)}>
          {posted && <PostedCard key={posted.id} p={posted} best={progress.maps?.[posted.id] ?? 0} ride={ride} onRide={onRide} onPlay={() => onPlay(posted)} onShare={onShare} />}
          {draft && <DraftCard key={draft.id} d={draft} live={shelf.own.find((p) => p.id === draft.posted)} onBuild={() => onBuild(draft)} onShare={onShare} />}
          {!posted && !draft && <p className="note">Your maps show up here, saved as you build</p>}
        </div>
      </div>
    </>
  );
}

/** Where a new map starts from. */
export function NewMapPage({ prefs, onChange, onGo }: { prefs: MountainPrefs; onChange: (p: Partial<MountainPrefs>) => void; onGo: (region: Region['id'], light: Light, gates: boolean) => void }) {
  const [gates, setGates] = useState(true);
  const region = REGIONS.find((r) => r.id === prefs.region) ?? REGIONS[0]!;
  return (
    <>
      <Crumb title="New map">Choose where it starts. You can move it later</Crumb>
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
            <div className="title">
              <h2>{region.name}</h2>
              <p>Put gates, jumps, half-pipes and forest on the real mountain, then ride what you built.</p>
            </div>
            <LightPick prefs={prefs} onChange={onChange} />
            <section>
              <Head>Begin with</Head>
              <Seg
                label="Begin with"
                value={gates}
                onPick={setGates}
                options={[
                  { id: true, name: 'A line of gates' },
                  { id: false, name: 'Empty slope' },
                ]}
              />
            </section>
          </div>
          <button type="button" className="cta" onClick={() => onGo(region.id, prefs.light, gates)}>
            Start building
          </button>
        </div>
      </div>
    </>
  );
}

const Big = ({ map, children }: { map: CustomMap; children?: React.ReactNode }) => (
  <div className="big" data-light={map.light}>
    <img src={`./ui/region-${placeOf(map).id}.webp`} alt="" draggable={false} />
    <Plan map={map} />
    {children}
  </div>
);

const Numbers = ({ map }: { map: CustomMap }) => (
  <dl className="facts">
    <Fact name="Long">{metres(map).toLocaleString()} m</Fact>
    <Fact name="Gates">{gatesOf(map).length}</Fact>
    <Fact name="Jumps">{jumps(map)}</Fact>
    <Fact name="Light">{lightOf(map)}</Fact>
  </dl>
);

function Share({ id, name, onShare }: { id: string; name: string; onShare: CommunityProps['onShare'] }) {
  const [said, setSaid] = useState('');
  return (
    <button type="button" className="link" onClick={() => void onShare({ id, name }).then(setSaid)}>
      <LinkIcon />
      {said || 'Share'}
    </button>
  );
}

function PostedCard({ p, best, ride, onRide, onPlay, onShare }: { p: Posted; best: number; ride: AlpineRide; onRide: (r: AlpineRide) => void; onPlay: () => void; onShare: CommunityProps['onShare'] }) {
  const shelf = useShelf();
  const [asking, setAsking] = useState(false);
  const times = medalTimesOf(p.map);
  const got = best ? times.filter((t) => best <= t).length : 0;
  return (
    <>
      <div className="scroll">
        <Big map={p.map} />
        <div className="title">
          <h2>{p.map.name}</h2>
          <p>
            By {p.by}. {placeOf(p.map).name}
          </p>
        </div>
        {!p.ours && (
          <div className="small">
            <button type="button" className="link" aria-pressed={p.liked} data-on={p.liked || undefined} onClick={() => void shelf.like(p)}>
              <HeartIcon />
              {p.liked ? 'Liked' : 'Like'}
              {p.likes > 0 && ` ${count(p.likes)}`}
            </button>
            <Share id={p.id} name={p.map.name} onShare={onShare} />
            <button type="button" className="link" aria-expanded={asking} onClick={() => setAsking(!asking)}>
              Report
            </button>
          </div>
        )}
        {asking && <Seg label="What is wrong with it" value={'' as Reason} onPick={(r) => void shelf.report(p, r)} options={REASONS} />}
        {shelf.note && (
          <p className="note" role="status">
            {shelf.note}
          </p>
        )}
        <Numbers map={p.map} />
        <section>
          <Head note={best ? `Your best ${clock(best)}` : 'Not ridden yet'}>Medals</Head>
          <ol className="goals across">
            {([3, 2, 1] as const).map((tier) => (
              <li key={tier} data-got={got >= tier || undefined}>
                <TimeMedal tier={tier} size={3.4} />
                <b>{clock(times[tier - 1]!)}</b>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <Head>Vehicle</Head>
          <Seg
            label="Vehicle"
            value={ride}
            onPick={onRide}
            options={[
              { id: 'skis', name: 'Skis', icon: <SkisIcon /> },
              { id: 'sledge', name: 'Sledge', icon: <SledgeIcon /> },
            ]}
          />
        </section>
      </div>
      <button type="button" className="cta" onClick={onPlay}>
        Ride it
      </button>
    </>
  );
}

function DraftCard({ d, live, onBuild, onShare }: { d: Draft; live?: Posted; onBuild: () => void; onShare: CommunityProps['onShare'] }) {
  const shelf = useShelf();
  const [sure, setSure] = useState(false);
  const stuck = problemWith(d.map);
  const changed = !!d.posted && !!live && !shelf.upToDate(d);
  return (
    <>
      <div className="scroll">
        <Big map={d.map} />
        <div className="title">
          <h2>{d.map.name}</h2>
          <p>{live?.held ? 'On hold until RUN has looked at it. Only you can see it' : d.posted && !changed ? `Posted. ${many(live?.plays ?? 0, 'rider')}, ${many(live?.likes ?? 0, 'like')}` : d.map.time ? `You rode it in ${clock(d.map.time)}` : (stuck ?? 'Ride it clean once, then you can post it')}</p>
        </div>
        <Numbers map={d.map} />
        <div className="small">
          {d.posted && <Share id={d.posted} name={d.map.name} onShare={onShare} />}
          {sure ? (
            <>
              <span>Delete it{d.posted ? ' for everybody' : ''}? There is no way back</span>
              <button type="button" className="link" data-bad onClick={() => void shelf.discard(d.id)}>
                Delete
              </button>
              <button type="button" className="link" onClick={() => setSure(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" className="link" onClick={() => setSure(true)}>
              <BinIcon />
              Delete
            </button>
          )}
        </div>
        {shelf.note && (
          <p className="note" role="status">
            {shelf.note}
          </p>
        )}
      </div>
      <div className="pair">
        {d.map.time > 0 && (!d.posted || changed) && (
          <button type="button" className="cta" disabled={shelf.posting} onClick={() => void shelf.post(d.id)}>
            {shelf.posting ? 'Posting' : d.posted ? 'Post changes' : 'Post it'}
          </button>
        )}
        <button type="button" className={d.map.time > 0 && (!d.posted || changed) ? 'btn' : 'cta'} onClick={onBuild}>
          {d.map.pieces.length ? 'Keep building' : 'Start building'}
        </button>
      </div>
    </>
  );
}
