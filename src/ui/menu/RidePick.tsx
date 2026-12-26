import type { Ride } from '../../models';
import { SLEIGH_WINS } from '../../tracks';
import { Seg } from '../bits';
import { SkisIcon, SledgeIcon, SleighIcon } from '../icons';

/** What you race on. The sleigh waits behind race wins. */
export function RidePick({ ride, onRide, wins }: { ride: Ride; onRide: (ride: Ride) => void; wins: number }) {
  return (
    <Seg
      label="Ride"
      value={ride}
      onPick={onRide}
      options={[
        { id: 'skis', name: 'Skis', icon: <SkisIcon /> },
        { id: 'sledge', name: 'Sledge', icon: <SledgeIcon /> },
        { id: 'sleigh', name: 'Sleigh', icon: <SleighIcon />, locked: wins < SLEIGH_WINS ? `${wins}/${SLEIGH_WINS} wins` : undefined, label: wins < SLEIGH_WINS ? `Sleigh, win ${SLEIGH_WINS} races to unlock. ${wins} won` : 'Sleigh' },
      ]}
    />
  );
}
