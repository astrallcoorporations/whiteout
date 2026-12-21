import type { Tick } from '../GameEvents';
import { BEND_SPEED } from '../terrain';
import { clock, trackById } from '../tracks';
import { mapPoint, wayPath, wayPoint } from './MiniMap';

const GAUGE_TRAVEL = 78; // px either side of centre
const DIAL_MAX = 260; // km/h
const DANGER_RANGE = 72; // metres at which the avalanche bar is empty

/**
 * Writes the per-frame Tick into the DOM. Element references are looked up once and every write is
 * skipped when nothing changed, so React and layout stay out of the frame loop.
 */
export class HudView {
  private el = new Map<string, HTMLElement>();
  private cache = new Map<string, string>();
  private shownScore = 0;
  private lastScore = 0;
  private lastCombo = 1;
  private lastPlace = 0;
  private lastTime = 0;
  private ratedUntil = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private root: HTMLElement) {
    root.querySelectorAll<HTMLElement>('[data-hud]').forEach((e) => this.el.set(e.dataset['hud']!, e));
  }

  /** The map was swapped for another one: find its parts again and redraw them. */
  rescan() {
    this.el.clear();
    this.cache.clear();
    this.root.querySelectorAll<HTMLElement>('[data-hud]').forEach((e) => this.el.set(e.dataset['hud']!, e));
  }

  reset() {
    this.shownScore = this.lastScore = 0;
    this.lastCombo = 1;
    this.lastPlace = 0;
  }

  update = (t: Tick) => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.attr('event', t.course === 'glide' ? 'glide' : 'ski');
    this.attr('watching', t.watching ? 'yes' : 'no');
    this.text('watching', t.watching);
    this.text('place', String(t.place));
    this.text('field', `/${t.racers.filter((r) => !r.away).length}`);
    if (t.place !== this.lastPlace) {
      if (this.lastPlace && t.place < this.lastPlace) this.bump('placeBox', 1.3);
      this.lastPlace = t.place;
    }
    this.attr('phase', t.phase);
    this.attr('hint', t.hint ?? 'none');
    this.attr('eagle', t.eagle ? 'yes' : 'no');
    this.attr('cine', t.cine ? 'yes' : 'no');
    this.attr('course', t.race ? 'race' : 'endless');
    this.text('distance', t.race ? '' : `${Math.floor(t.distance).toLocaleString()} m`);
    if (t.race) this.updateProgress(t, t.distance + t.race.left);
    else this.updateWay(t);

    // The counter chases the real score, so big payouts visibly roll in.
    if (t.score < this.shownScore) this.shownScore = t.score;
    this.shownScore += (t.score - this.shownScore) * (1 - Math.exp(-9 * dt));
    if (t.score - this.shownScore < 1) this.shownScore = t.score;
    this.text('score', t.race ? clock(t.race.time) : Math.floor(this.shownScore).toLocaleString());
    if (!t.race && t.score - this.lastScore > 35) this.bump('score', 1.18);
    this.lastScore = t.score;
    this.text('combo', t.combo > 1 ? `x${t.combo}` : '');
    if (t.combo > this.lastCombo) this.bump('combo', 1.5);
    this.lastCombo = t.combo;

    if (String(t.combo) !== this.cache.get('n:combo')) {
      this.cache.set('n:combo', String(t.combo));
      this.bump('multi', 1.4);
    }
    this.text('multi', `x${t.combo}`);
    this.text('multiScore', Math.floor(this.shownScore).toLocaleString());
    this.arc('multiArc', Math.min(1, t.combo / 9));

    const kmh = t.speed * 3.6;
    this.text('speed', String(Math.round(kmh)));
    this.arc('speedArc', Math.min(1, kmh / DIAL_MAX));
    this.attr('pace', t.boosting || t.raging > 0 ? 'boost' : t.braking ? 'brake' : t.tucking ? 'tuck' : 'cruise');

    const raging = t.raging > 0;
    this.arc('rageArc', raging ? t.raging : t.rage);
    this.attr('rage', raging ? 'active' : t.rage >= 1 ? 'full' : 'filling');

    this.attr('rocket', t.rocket >= 1 ? 'ready' : 'charging');
    this.attr('shield', t.shield >= 1 ? 'up' : 'down');
    this.attr('hover', t.hovering ? 'on' : t.hover >= 1 ? 'ready' : 'charging');
    this.arc('shieldRing', t.shield);
    this.arc('rocketRing', t.rocket);
    this.arc('hoverRing', t.hover);
    this.arc('focusRing', t.focus);
    this.attr('focus', t.focusing ? 'on' : t.focus < 0.99 ? 'filling' : 'full');
    this.attr('stick', t.stick ? 'on' : 'off');
    if (t.stick) {
      this.style('stick', 'transform', `translate(${t.stick.x.toFixed(0)}px, ${t.stick.y.toFixed(0)}px)`);
      this.style('stickDot', 'transform', `translateX(${t.stick.dx.toFixed(0)}px)`);
    }

    t.racers.forEach((r, i) => {
      if (!i) return;
      const on = r.tag !== null && r.say !== '';
      this.style(`say${i}`, 'opacity', on ? '1' : '0');
      if (!on) {
        this.cache.delete(`line:say${i}`);
        return;
      }
      this.speech(`say${i}`, r.name, r.color, r.say, r.shown);
      // Keep the bubble on screen: a rival at the very edge still gets their whole line read.
      const x = Math.min(0.86, Math.max(0.14, r.tag!.x));
      const y = Math.max(0.16, r.tag!.y);
      // The play layer is zoomed up on some screens, which would scale the move too: undo it.
      const z = this.zoom();
      this.style(`say${i}`, 'transform', `translate(${((x * 100) / z).toFixed(2)}vw, ${((y * 100) / z).toFixed(2)}vh) translate(-50%, -100%)`);
    });
    const talk = t.talk;
    this.style('talk', 'opacity', talk ? '1' : '0');
    if (talk) {
      this.attr('radio', talk.radio ? 'yes' : 'no');
      this.speech('talk', talk.name, talk.color, talk.text, talk.shown);
    } else this.cache.delete('line:talk');

    this.attr('air', t.airborne ? 'yes' : 'no');
    const off = Math.max(-1, Math.min(1, t.landingError / 1.35));
    this.style('marker', 'transform', `translateY(${(-off * GAUGE_TRAVEL).toFixed(1)}px)`);
    const error = Math.abs(t.landingError);
    this.attr('landing', error < 0.22 ? 'perfect' : error < 0.5 ? 'clean' : error < 1.35 ? 'sloppy' : 'crash');

    this.attr('tricking', t.trick ? 'yes' : 'no');
    if (t.trick) {
      if (this.cache.get('text:trick') !== t.trick) this.bump('trick', 1.2);
      this.text('trick', t.trick);
      this.text('trickPoints', `+${Math.round(t.trickPoints).toLocaleString()}`);
    }

    this.attr('dive', t.dive.cue);
    this.attr('flung', t.dive.fling > 0.05 ? 'yes' : 'no');
    if (t.dive.cue === 'save') {
      // The ring closes in on the button as the snow comes up. Inside the last third is perfect.
      this.style('diveRing', 'transform', `scale(${(2.2 - 1.2 * t.dive.timing).toFixed(3)})`);
      this.attr('diveTiming', t.dive.timing > 0.67 ? 'perfect' : 'early');
    }
    this.updateLetters(t);
    this.updateDanger(t);
    this.updateCallout(t);
    // One message at a time: what you must do, then what you did, then what you could try.
    const cue = (this.root.dataset['cue'] ?? 'none') !== 'none';
    this.attr('say', cue ? 'cue' : now < this.ratedUntil ? 'rating' : t.hint ? 'hint' : 'none');


  };

  private lastLetters = 0;
  private lastNear = 0;

  /** T-A-L-O-N, the near-miss pop-up and the rewind offer after a crash. */
  private updateLetters(t: Tick) {
    this.attr('letters', t.letters < 0 ? 'off' : t.talon ? 'talon' : String(t.letters));
    if (t.letters > this.lastLetters && t.letters > 0) this.bump(`letter${t.letters - 1}`, 1.7);
    if (t.talon && this.lastLetters < 5) for (let i = 0; i < 5; i++) this.bump(`letter${i}`, 1.5);
    this.lastLetters = t.talon ? 5 : Math.max(0, t.letters);

    this.attr('near', t.near ? 'on' : 'off');
    if (t.near && t.near.id !== this.lastNear) {
      this.lastNear = t.near.id;
      this.text('near', t.near.text);
      if (!this.calm.matches) {
        this.el.get('near')?.animate(
          [
            { transform: 'translateY(14px) scale(.7)', opacity: 0 },
            { transform: 'translateY(-4px) scale(1.12)', opacity: 1, offset: 0.35 },
            { transform: 'translateY(0) scale(1)', opacity: 1 },
          ],
          { duration: 300, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
        );
      }
    }

    const r = t.rewind;
    this.attr('rewind', r === null ? 'none' : r === 'running' ? 'running' : 'ready');
    this.text('rewindLeft', r && r !== 'running' && r !== 'race' ? `${r} left` : '');
  }

  /** A reward is on screen. Lessons wait for it. */
  rated() {
    this.ratedUntil = performance.now() + 1150;
  }

  /** The whole course on one small map: where everyone is, where the snow is, and how far is left. */
  private updateProgress(t: Tick, length: number) {
    const share = (d: number) => Math.max(0, Math.min(1, d / length));
    const track = trackById(t.course);
    if (!track) return;
    t.racers.forEach((r, i) => {
      const [x, y] = mapPoint(track, share(r.distance));
      this.style(`dot${i}`, 'opacity', r.away ? '0' : '1');
      this.style(`dot${i}`, 'transform', `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`);
    });
    this.arc('snow', t.avalanche === null ? 0 : share(t.distance - t.avalanche));
    this.text('left', `${(Math.max(0, length - t.distance) / 1000).toFixed(1)} km`);
  }

  /** The endless run has no far end: draw the part around you, and say how far you have come. */
  private updateWay(t: Tick) {
    const d = t.distance;
    const all = wayPath(d);
    this.path('wayEdge', all);
    this.path('wayRun', all);
    this.path('waySnow', t.avalanche === null ? '' : wayPath(d, -Infinity, d - t.avalanche));
    t.racers.forEach((r, i) => {
      const [x, y] = wayPoint(r.distance, d);
      this.style(`dot${i}`, 'transform', `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`);
    });
    this.text('left', `${Math.floor(d).toLocaleString()} m`);
  }

  private path(key: string, d: string) {
    if (this.cache.get(`path:${key}`) === d) return;
    this.cache.set(`path:${key}`, d);
    this.el.get(key)?.setAttribute('d', d);
  }

  private updateDanger(t: Tick) {
    this.attr('hunt', t.hunt ? 'yes' : 'no');
    if (t.hunt) {
      // Eagle chase: the bar fills as the next dive comes, and the count is your dodges.
      const k = t.hunt.threat;
      this.attr('danger', k > 0.7 ? 'critical' : k > 0.3 ? 'near' : 'far');
      this.text('dangerLabel', 'Eagle');
      this.text('dangerValue', `${t.hunt.dodged} dodged`);
      this.style('dangerFill', 'transform', `scaleX(${Math.max(0.03, k).toFixed(3)})`);
      return;
    }
    if (t.surfing > 0) {
      this.attr('danger', 'surf');
      this.text('dangerLabel', 'Surfing');
      this.text('dangerValue', '');
      this.style('dangerFill', 'transform', `scaleX(${t.surfing.toFixed(3)})`);
    } else if (t.avalanche !== null) {
      const gap = Math.max(0, t.avalanche);
      this.attr('danger', gap < 16 ? 'critical' : gap < 38 ? 'near' : 'far');
      this.text('dangerLabel', 'Avalanche');
      this.text('dangerValue', `${Math.round(gap)} m`);
      this.style('dangerFill', 'transform', `scaleX(${Math.max(0.03, 1 - gap / DANGER_RANGE).toFixed(3)})`);
    } else this.attr('danger', 'none');
  }

  private updateCallout(t: Tick) {
    const next = t.next;
    this.attr('next', next?.type ?? 'none');
    if (!next) {
      this.attr('cue', 'none');
      return;
    }
    const mustJump = next.type === 'logs' || next.type === 'crevasse';
    // Cue on time to impact, not distance, so it reads the same at any speed.
    const soon = next.distance < Math.max(18, t.speed * 0.8);
    // Said early enough to do something about it.
    const hot = next.type === 'bends' && t.speed > (next.limit ?? BEND_SPEED) + 2 && next.distance < t.speed * 2.2;
    this.attr('cue', mustJump && soon ? 'jump' : hot ? 'slow' : 'none');
    const hop = next.type === 'cable' && next.distance < Math.max(14, t.speed * 0.6);
    this.text('nextDistance', hop ? 'Jump on' : hot ? 'Slow down' : mustJump && soon ? 'Jump' : `${Math.round(next.distance / 5) * 5}m`);
  }

  private zoomed = { at: 0, value: 1 };

  /** How much the layer holding the bubbles is zoomed. Read twice a second at most: it only changes with the layout. */
  private zoom(): number {
    const now = performance.now();
    if (now - this.zoomed.at > 500) {
      const layer = this.el.get('say1')?.parentElement;
      const z = layer ? parseFloat(getComputedStyle(layer).zoom) : 1;
      this.zoomed = { at: now, value: Number.isFinite(z) && z > 0 ? z : 1 };
    }
    return this.zoomed.value;
  }

  /** A rival's line, typed out letter by letter. The untyped rest is laid out but hidden, so the card never jumps in size. */
  private speech(key: string, name: string, color: string, line: string, shown: number) {
    if (this.cache.get(`line:${key}`) !== `${name}:${line}`) {
      this.cache.set(`line:${key}`, `${name}:${line}`);
      const card = this.el.get(`${key}Card`) ?? this.el.get(key);
      card?.style.setProperty('--who', color);
      if (!this.calm.matches) card?.animate([{ transform: 'scale(.55) translateY(10px)', opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.65 }, { transform: 'scale(1)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
    }
    const typed = this.calm.matches ? line.length : Math.min(line.length, shown);
    this.text(`${key}Name`, name);
    this.text(`${key}Text`, line.slice(0, typed));
    this.text(`${key}Rest`, line.slice(typed));
  }

  private text(key: string, value: string) {
    if (this.cache.get(`text:${key}`) === value) return;
    this.cache.set(`text:${key}`, value);
    const el = this.el.get(key);
    if (el) el.textContent = value;
  }

  private style(key: string, prop: 'transform' | 'opacity', value: string) {
    const id = `${prop}:${key}`;
    if (this.cache.get(id) === value) return;
    this.cache.set(id, value);
    const el = this.el.get(key);
    if (el) el.style[prop] = value;
  }

  private arc(key: string, share: number) {
    const value = (100 - share * 100).toFixed(1);
    if (this.cache.get(`arc:${key}`) === value) return;
    this.cache.set(`arc:${key}`, value);
    const el = this.el.get(key);
    if (el) el.style.strokeDashoffset = value;
  }

  /** State the stylesheet reacts to, as data attributes on the HUD root. */
  private attr(key: string, value: string) {
    if (this.cache.get(`attr:${key}`) === value) return;
    this.cache.set(`attr:${key}`, value);
    this.root.dataset[key] = value;
  }

  private bump(key: string, scale: number) {
    if (this.calm.matches) return;
    this.el.get(key)?.animate([{ transform: `scale(${scale})` }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' });
  }
}
