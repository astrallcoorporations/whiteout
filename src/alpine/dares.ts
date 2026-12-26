import type { RiderEvent } from './rider';

/** What can count toward a dare. Everything here is something the game already notices. */
export type Deed = RiderEvent | { type: 'line' } | { type: 'dug' } | { type: 'chain'; combo: number } | { type: 'fast'; kmh: number; dt: number };

interface Dare {
  text: string;
  need: number;
  /** How far this gets you. Below 0 starts the count again. */
  of: (d: Deed) => number;
}

const landed = (test: (d: Extract<Deed, { type: 'land' }>) => boolean) => (d: Deed) => (d.type === 'land' && test(d) ? 1 : 0);
const turns = (r: number) => Math.round(Math.abs(r) / Math.PI);

/** Easy ones to begin with, in this order. After that, whatever comes. */
const FIRST: Dare[] = [
  { text: 'Take three jumps', need: 3, of: landed((d) => d.air > 0.7) },
  { text: 'Follow a line of golden feathers to its end', need: 1, of: (d) => (d.type === 'line' ? 1 : 0) },
  { text: 'Brake through a turn, then let go', need: 1, of: (d) => (d.type === 'drift' && d.power > 0.5 ? 1 : 0) },
  { text: 'Land a 360', need: 1, of: landed((d) => turns(d.spin) >= 2) },
];
const MORE: Dare[] = [
  { text: 'Land a back flip', need: 1, of: landed((d) => d.flip > 5) },
  { text: 'Land a front flip', need: 1, of: landed((d) => d.flip < -5) },
  { text: 'Hold a grab and land it', need: 1, of: landed((d) => d.grabs.length > 0) },
  { text: 'Fly for two seconds', need: 1, of: landed((d) => d.air >= 2) },
  { text: 'Clear 50 metres in one jump', need: 1, of: landed((d) => d.length >= 50) },
  { text: 'Pass 140 km/h', need: 1, of: (d) => (d.type === 'fast' && d.kmh >= 140 ? 1 : 0) },
  { text: 'Stay over 110 km/h for six seconds', need: 6, of: (d) => (d.type === 'fast' ? (d.kmh >= 110 ? d.dt : -1) : d.type === 'crash' ? -1 : 0) },
  { text: 'Link four clean turns', need: 1, of: (d) => (d.type === 'carve' && d.chain >= 4 ? 1 : 0) },
  { text: 'Three close calls without falling', need: 3, of: (d) => (d.type === 'close' ? 1 : d.type === 'crash' ? -1 : 0) },
  { text: 'Dig up something buried', need: 1, of: (d) => (d.type === 'dug' ? 1 : 0) },
  { text: 'Chain tricks up to x4', need: 1, of: (d) => (d.type === 'chain' && d.combo >= 4 ? 1 : 0) },
  { text: 'Two spins in a row, no falling', need: 2, of: (d) => (d.type === 'land' && turns(d.spin) >= 2 ? 1 : d.type === 'crash' ? -1 : 0) },
  { text: 'Two full power slides', need: 2, of: (d) => (d.type === 'drift' && d.power > 0.9 ? 1 : 0) },
];

/** One thing at a time to try on the way down. Finish it and another is waiting. */
export class Dares {
  done = 0;
  private now: Dare = FIRST[0]!;
  private at = 0;
  private rest = 0;
  private left: Dare[] = [];

  reset(first: number) {
    this.done = 0;
    this.rest = 0;
    this.left = [...FIRST.slice(first), ...[...MORE].sort(() => Math.random() - 0.5)];
    this.next();
  }

  private next() {
    if (!this.left.length) this.left = [...MORE].sort(() => Math.random() - 0.5);
    this.now = this.left.shift()!;
    this.at = 0;
  }

  get text() {
    const { text, need } = this.now;
    // Seconds are felt, not counted. Everything else says how far along you are.
    return need > 1 && this.at >= 1 && need < 6 ? `${text}  ${Math.min(need, Math.floor(this.at))} of ${need}` : text;
  }

  get finished() {
    return this.rest > 0;
  }

  /** True when the words have changed: a new dare is up. */
  step(dt: number): boolean {
    if (this.rest <= 0 || (this.rest -= dt) > 0) return false;
    this.next();
    return true;
  }

  /** 'done' when that was it, 'on' when it got them closer. */
  tell(d: Deed): 'done' | 'on' | null {
    if (this.rest > 0) return null;
    const by = this.now.of(d);
    if (!by) return null;
    this.at = by < 0 ? 0 : this.at + by;
    if (this.at < this.now.need) return d.type === 'fast' ? null : 'on';
    this.done++;
    this.rest = 2.6;
    return 'done';
  }
}
