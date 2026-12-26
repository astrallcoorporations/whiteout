import type { FeedLine } from './types';
import type { RiderEvent } from './rider';

type Landing = Extract<RiderEvent, { type: 'land' }>;

const GRABS: Record<string, [string, number]> = {
  mute: ['Mute Grab', 120],
  tail: ['Tail Grab', 110],
  safety: ['Safety Grab', 100],
  spread: ['Spread Eagle', 130],
  superman: ['Superman', 180],
  nohands: ['No Hander', 90],
};
const TIMES = ['', '', 'Double ', 'Triple ', 'Quad '];
/** Seconds a chain stays alive on the snow. */
export const CHAIN = 5.5;

/** Points, the chain that multiplies them, and the words for what you just did. */
export class Score {
  points = 0;
  combo = 1;
  left = 0;
  /** Everything counts this many times over while the Talon flies with you. */
  favour = 1;
  best = '';
  private bestWorth = 0;
  biggestAir = 0;

  reset() {
    this.points = this.bestWorth = this.biggestAir = this.left = 0;
    this.combo = this.favour = 1;
    this.best = '';
  }

  step(dt: number, airborne: boolean) {
    if (this.combo > 1 && !airborne && (this.left -= dt / CHAIN) <= 0) {
      this.combo = 1;
      this.left = 0;
    }
  }

  add(label: string, points: number, tone: FeedLine['tone'] = 'plain'): FeedLine {
    const worth = Math.round((points * this.combo * this.favour) / 10) * 10;
    this.points += worth;
    return { label, points: worth, tone };
  }

  /** What a landing is worth, line by line. */
  landed(e: Landing, sledge: boolean): FeedLine[] {
    const out: FeedLine[] = [];
    const halves = Math.round(Math.abs(e.spin) / Math.PI);
    const flips = Math.round(Math.abs(e.flip) / (Math.PI * 2));
    this.biggestAir = Math.max(this.biggestAir, e.air);
    let name = '';
    let worth = 0;
    if (flips) {
      name = `${TIMES[flips] ?? `${flips}x `}${e.flip < 0 ? 'Front Flip' : 'Back Flip'}`;
      worth += flips === 1 ? 200 : 200 * flips * flips * 0.8;
    }
    if (halves) {
      const turn = halves * 180;
      if (flips && halves >= 2) {
        name = `${TIMES[flips] ?? ''}Cork ${turn}`;
        worth = worth * 1.4 + halves * 90;
      } else {
        name = name ? `${name} ${turn}` : sledge ? `${turn} Spin` : `${turn}`;
        worth += halves === 1 ? 60 : halves * 90;
      }
    }
    for (const g of e.grabs) {
      const [label, points] = GRABS[g] ?? ['Grab', 80];
      name = name ? `${name} ${label.replace(' Grab', '')}` : label;
      worth += points + e.grab * 60;
    }
    const trick = worth > 0;
    if (trick) {
      const line = this.add(name, worth, worth > 450 ? 'great' : 'good');
      out.push(line);
      if (line.points > this.bestWorth) {
        this.bestWorth = line.points;
        this.best = name;
      }
    }
    if (e.air > 1.7) out.push(this.add('Big Air', Math.round(e.air * 6) * 10, 'good'));
    else if (e.air > 0.85) out.push(this.add('Air Time', Math.round(e.air * 5) * 10));
    if (e.switch) out.push(this.add('Switch Landing', 80));
    if (e.quality > 0.8 && (trick || e.air > 1.1)) out.push(this.add('Perfect Landing', 150, 'good'));
    else if (e.quality < 0.3 && e.air > 0.7) out.push({ label: 'Sketchy', points: 0, tone: 'bad' });
    if (trick || e.air > 1.1) {
      if (e.quality > 0.3) this.combo = Math.min(8, this.combo + 1);
      this.left = 1;
    }
    return out;
  }

  /** Riding with style keeps a chain going between tricks. */
  keep(share: number) {
    if (this.combo > 1) this.left = Math.min(1, this.left + share);
  }

  fell() {
    this.combo = 1;
    this.left = 0;
  }
}
