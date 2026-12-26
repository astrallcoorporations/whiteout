import type { AlpineMode, AlpineTick, FeedLine, Objective } from '../../alpine/types';
import { clock } from '../../tracks';
import { calm } from '../node';

const LINES = 4; // tricks on screen at once
const STAY = 3600; // ms before one fades
const CHEER = 1500;
/** What you are doing with your speed, in a word. */
const WAYS = { cruise: '', push: 'Push', tuck: 'Tuck', brake: 'Brake', slide: 'Drift', boost: 'Boost' };

/**
 * Writes the open mountain's numbers into the page. Everything is looked up once, and a write only happens when what
 * the player would see has changed, so a frame with nothing new costs a handful of comparisons.
 */
export class AlpineHudView {
  private el = new Map<string, HTMLElement>();
  private was = new Map<string, string | number>();
  private width = 1;
  private height = 1;
  private watch: ResizeObserver;
  private rows: { box: HTMLElement; label: HTMLElement; points: HTMLElement; gone: number; tone: string }[];
  private gone = 0;
  private shown = 0;
  private last = 0;
  private combo = 1;
  private big: 'points' | 'distance' = 'points';
  /** The latest frame, for the pause screen. */
  now: AlpineTick | null = null;

  constructor(private root: HTMLElement) {
    root.querySelectorAll<HTMLElement>('[data-a]').forEach((e) => this.el.set(e.dataset['a']!, e));
    const feed = this.el.get('feed')!;
    this.rows = Array.from({ length: LINES }, (_, i) => {
      const box = feed.children[i] as HTMLElement;
      return { box, label: box.children[0] as HTMLElement, points: box.children[1] as HTMLElement, gone: 0, tone: '' };
    });
    this.watch = new ResizeObserver(([e]) => {
      this.width = e!.contentRect.width;
      this.height = e!.contentRect.height;
    });
    this.watch.observe(root);
  }

  dispose() {
    this.watch.disconnect();
  }

  /** A new run: nothing on the board. */
  start(mode: AlpineMode) {
    this.big = mode === 'endless' ? 'distance' : 'points';
    this.attr('mode', mode);
    this.text('unit', mode === 'endless' ? 'm' : 'pts');
    this.shown = this.last = 0;
    this.combo = 1;
    this.now = null;
    for (const r of this.rows) {
      r.gone = 0;
      r.box.style.opacity = '0';
    }
    this.style('gain', 'opacity', '0');
  }

  tick = (t: AlpineTick) => {
    this.now = t;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;

    // Points roll up to their new value. Distance is already moving.
    const score = this.big === 'distance' ? t.distance : t.points;
    if (this.big === 'distance' || score < this.shown) this.shown = score;
    this.shown += (score - this.shown) * (1 - Math.exp(-9 * dt));
    if (score - this.shown < 1) this.shown = score;
    this.number('score', Math.floor(this.shown));

    this.number('kmh', Math.round(t.kmh));
    // Half a percent is under a pixel round the arc.
    const arc = Math.round(t.arc * 200) / 2;
    if (this.was.get('arc') !== arc) {
      this.was.set('arc', arc);
      this.el.get('arc')!.style.strokeDashoffset = String(100 - arc);
    }

    const rush = Math.round(t.rush * 100);
    if (this.was.get('rush') !== rush) {
      this.was.set('rush', rush);
      this.el.get('rush')!.style.strokeDashoffset = String(100 - rush);
    }
    this.attr('way', t.way);
    this.attr('full', rush >= 99 ? 'yes' : 'no');
    this.text('way', WAYS[t.way] || (rush >= 99 ? 'Boost ready' : ''));

    const chained = t.combo > 1;
    this.attr('combo', chained ? 'on' : 'off');
    if (chained) {
      const n = Number.isInteger(t.combo) ? String(t.combo) : t.combo.toFixed(1);
      if (t.combo > this.combo) this.pop('multi', 1.35);
      this.text('multi', `x${n}`);
      this.style('left', 'transform', `scaleX(${(Math.round(t.comboLeft * 100) / 100).toFixed(2)})`);
    }
    this.combo = t.combo;

    const air = t.airborne && (t.trick !== '' || t.air > 0.7);
    this.attr('air', t.airborne ? 'yes' : 'no');
    this.style('trick', 'opacity', air ? '1' : '0');
    if (air) {
      this.text('trickName', t.trick || 'Air');
      this.text('trickAir', `${t.air.toFixed(1)} s`);
    }

    this.attr('timed', t.clock === null ? 'no' : t.clock < 10 && t.progress === null ? 'low' : 'yes');
    if (t.clock !== null) this.text('clock', this.time(t.clock));
    this.text('gates', t.progress ? `${t.progress[0]} of ${t.progress[1]}` : '');

    const m = t.marker;
    this.style('marker', 'opacity', m ? '1' : '0');
    if (m) {
      // Held at the right edge it stays above the list of points.
      const y = m.edge && m.x > 0.7 ? Math.min(m.y, 0.48) : m.y;
      this.style('marker', 'transform', `translate(${Math.round(m.x * this.width)}px, ${Math.round(y * this.height)}px)`);
      this.text('metres', `${m.metres < 100 ? Math.round(m.metres) : Math.round(m.metres / 5) * 5} m`);
      this.attr('edge', m.edge ? (m.x < 0.12 ? 'left' : m.x > 0.88 ? 'right' : 'yes') : 'no');
    }

    this.style('danger', 'opacity', t.danger > 0.04 ? (Math.round(t.danger * 20) / 20).toFixed(2) : '0');
    const chased = t.slide !== null && (this.big !== 'distance' || t.danger > 0.35);
    this.attr('chased', chased ? (t.danger > 0.6 ? 'close' : 'yes') : 'no');
    if (chased) this.text('slide', t.danger > 0.82 ? 'Right behind you' : `Avalanche ${Math.round(t.slide! / 5) * 5} m behind`);

    for (const r of this.rows) {
      if (r.gone && now > r.gone) {
        r.gone = 0;
        r.box.style.opacity = '0';
      }
    }
    if (this.gone && now > this.gone) {
      this.gone = 0;
      this.style('gain', 'opacity', '0');
    }
  };

  /** Everything moves up one and the newest goes in at the bottom. */
  feed(line: FeedLine) {
    const now = performance.now();
    for (let i = 0; i < LINES - 1; i++) {
      const a = this.rows[i]!;
      const b = this.rows[i + 1]!;
      a.label.textContent = b.label.textContent;
      a.points.textContent = b.points.textContent;
      a.box.dataset['tone'] = b.box.dataset['tone'];
      a.gone = b.gone;
      a.box.style.opacity = b.gone ? '1' : '0';
    }
    const row = this.rows[LINES - 1]!;
    row.label.textContent = line.label;
    row.points.textContent = line.points ? `${line.points > 0 ? '+' : ''}${line.points.toLocaleString()}` : '';
    row.box.dataset['tone'] = line.tone;
    row.gone = now + STAY;
    row.box.style.opacity = '1';
    if (!calm()) {
      this.rows.forEach((r, i) => r.gone && r.box.animate([{ transform: i === LINES - 1 ? 'translateX(2.4rem)' : 'translateY(100%)', opacity: i === LINES - 1 ? 0 : 1 }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.16,.9,.24,1)' }));
    }
    if (line.points > 0) {
      this.text('gain', `+${line.points.toLocaleString()} ${line.label}`);
      this.style('gain', 'opacity', '1');
      this.gone = now + CHEER + STAY / 2;
    }
  }

  objective(o: Objective | null) {
    this.attr('goal', o ? (o.done ? 'done' : 'yes') : 'no');
    if (!o) return;
    const fresh = this.was.get('text:goal') !== o.text;
    this.text('goalTitle', o.title);
    this.text('goal', o.text);
    if (fresh && !calm()) this.el.get('goalLine')?.animate([{ opacity: 0, transform: 'translateX(-1.2rem)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,.9,.24,1)' });
  }

  private time(s: number): string {
    // Tenths are enough to read at speed, and a tenth as many writes.
    const n = Math.max(0, s);
    return `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}.${Math.floor((n * 10) % 10)}`;
  }

  private number(key: string, n: number) {
    if (this.was.get(key) === n) return;
    this.was.set(key, n);
    this.el.get(key)!.textContent = n.toLocaleString();
  }

  private text(key: string, value: string) {
    if (this.was.get(`text:${key}`) === value) return;
    this.was.set(`text:${key}`, value);
    const el = this.el.get(key);
    if (el) el.textContent = value;
  }

  private style(key: string, prop: 'transform' | 'opacity', value: string) {
    const id = `${prop}:${key}`;
    if (this.was.get(id) === value) return;
    this.was.set(id, value);
    const el = this.el.get(key);
    if (el) el.style[prop] = value;
  }

  private attr(key: string, value: string) {
    if (this.was.get(`attr:${key}`) === value) return;
    this.was.set(`attr:${key}`, value);
    this.root.dataset[key] = value;
  }

  private pop(key: string, scale: number) {
    if (!calm()) this.el.get(key)?.animate([{ transform: `scale(${scale})` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' });
  }
}

/** A run's numbers so far, for the pause screen. */
export const factsOf = (t: AlpineTick | null): [string, string][] =>
  t
    ? [
        ['Altitude', `${Math.round(t.altitude).toLocaleString()} m`],
        ['Descent', `${Math.round(t.descent).toLocaleString()} m`],
        ['Distance', `${Math.round(t.distance).toLocaleString()} m`],
        ...(t.clock === null ? [] : ([['Clock', clock(t.clock)]] as [string, string][])),
      ]
    : [];
