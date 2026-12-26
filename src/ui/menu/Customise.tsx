import type { ReactNode } from 'react';
import { HATS } from '../../Flight';
import { JACKETS, OUTFITS, type Ride } from '../../models';
import { SLEIGH_WINS } from '../../tracks';
import { Head, at } from '../bits';
import { LockIcon, SledgeIcon, SleighIcon, StarIcon } from '../icons';
import { HatPic, JacketPic, SkisPic, TrousersPic } from '../Medal';
import type { Wardrobe } from '../mode';
import { Crumb } from './Ride';

interface CustomiseProps {
  outfit: number;
  onOutfit: (index: number) => void;
  wardrobe: Wardrobe;
  onWardrobe: (w: Wardrobe) => void;
  ride: Ride;
  onRide: (ride: Ride) => void;
  wins: number;
  stars: number;
}

interface Piece {
  name: string;
  /** What is still missing, short for the tile and in full for whoever has it read out. */
  lock?: [string, string] | null;
  picture: ReactNode;
}

/** One row of framed pieces. The name of the chosen one stands beside the heading. */
function Rack({ title, pieces, value, onPick, few, first }: { title: string; pieces: Piece[]; value: number; onPick: (i: number) => void; few?: boolean; first?: boolean }) {
  return (
    <section>
      <Head note={pieces[value]?.name}>{title}</Head>
      <div className={few ? 'kits few' : 'kits'} role="group" aria-label={title}>
        {pieces.map((p, i) => (
          <button key={p.name} type="button" disabled={!!p.lock} aria-pressed={value === i} data-first={(first && value === i) || undefined} aria-label={p.lock ? `${p.name}, needs ${p.lock[1]}` : p.name} title={p.name} onClick={() => onPick(i)}>
            {p.picture}
            {p.lock && (
              <small>
                <LockIcon /> {p.lock[0]}
              </small>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

const RIDES: Ride[] = ['skis', 'sledge', 'sleigh'];

/** What you wear, tried on straight away by the skier standing next to it. Only what the game can really change. */
export function CustomisePage({ outfit, onOutfit, wardrobe, onWardrobe, ride, onRide, wins, stars }: CustomiseProps) {
  const next = OUTFITS.find((o) => o.stars > stars);
  const o = OUTFITS[outfit]!;
  const stay = (need: number): Piece['lock'] => (need > stars ? [String(need), `${need} stars`] : null);
  return (
    <>
      <Crumb title="Customise">{next ? `${next.name} opens at ${next.stars} stars` : 'Everything is yours'}</Crumb>
      <div className="page">
        <div className="sheet side start in" style={at(1)}>
          <div className="scroll">
            <Rack first title="Jacket" value={outfit} onPick={onOutfit} pieces={OUTFITS.map((x) => ({ name: x.name, lock: stay(x.stars), picture: <JacketPic jacket={x.jacket} trim={x.trim} pattern={wardrobe.jacket} /> }))} />
            <Rack title="Design" value={wardrobe.jacket} onPick={(jacket) => onWardrobe({ ...wardrobe, jacket })} pieces={JACKETS.map((j, i) => ({ name: j.name, lock: stay(j.stars), picture: <JacketPic jacket={o.jacket} trim={o.trim} pattern={i} /> }))} />
            <Rack title="Trousers" value={wardrobe.trousers ?? outfit} onPick={(trousers) => onWardrobe({ ...wardrobe, trousers })} pieces={OUTFITS.map((x) => ({ name: x.name, lock: stay(x.stars), picture: <TrousersPic trousers={x.trousers} /> }))} />
            <div className="pair">
              <Rack few title="Head" value={wardrobe.hat} onPick={(hat) => onWardrobe({ ...wardrobe, hat })} pieces={HATS.map((h, i) => ({ name: h.name, lock: stay(h.stars), picture: <HatPic index={i} trim={o.trim} /> }))} />
              <Rack
                few
                title="Race on"
                value={RIDES.indexOf(ride)}
                onPick={(i) => onRide(RIDES[i]!)}
                pieces={[
                  { name: 'Skis', picture: <SkisPic trim={o.trim} /> },
                  { name: 'Sledge', picture: <SledgeIcon /> },
                  { name: 'Sleigh', lock: wins < SLEIGH_WINS ? [`${wins}/${SLEIGH_WINS}`, `${SLEIGH_WINS} race wins`] : null, picture: <SleighIcon /> },
                ]}
              />
            </div>
          </div>
          <p className="note">
            <span className="stars">
              <StarIcon /> {stars} stars
            </span>
            Three for a race win, two for second, one for third
          </p>
        </div>
      </div>
    </>
  );
}
