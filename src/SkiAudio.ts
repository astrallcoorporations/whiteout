import { fetchBig } from './asset';
import { loadStowKitPack } from './loadStowKitPack';

/**
 * Effects are synthesised, so they can follow speed, danger and slow motion every frame. The music is
 * recorded; a synthesised score covers for it until it has loaded.
 *
 *   loops, one-shots -> sfx  -+-> bus -> slow-motion low-pass -> limiter -> volume -> out
 *   music layers -> duck -----+
 *   sfx -> tunnel send -> reverb + slap echo -> bus
 */
export interface AudioState {
  speed: number; // m/s
  grounded: boolean;
  carve: number; // 0..1
  /** 0..1: skis sideways and scraping, the opposite of a clean carve. */
  skid?: number;
  braking: boolean;
  active: boolean;
  danger: number; // 0..1 avalanche proximity
  tunnel: number; // 0..1
  raging: boolean;
  slow: number; // time scale 0..1
  surfing: boolean;
  /** Looking out through the rider's own eyes: everything is closer to your ears. */
  eyes: boolean;
  /** On the reindeer sleigh: the harness bells ring with the gallop. */
  bells?: boolean;
  /** Whole strides the team has run: the bells shake once on each. */
  beat?: number;
  /** What the skis are on: corduroy hisses, powder whumps, ice rattles. */
  snow?: 'groomed' | 'powder' | 'ice';
  /** 0..1: an overloaded edge juddering on the snow. */
  chatter?: number;
  /** On a sledge: steel runners sing instead of edges hissing. */
  sledge?: boolean;
  /** 0..1: a heel dug into the snow, crunching. */
  heel?: number;
}

const VOLUME = 0.75;
const MUSIC = 0.5;

const STEP = 60 / 150 / 4; // a sixteenth at 150 BPM
const LOOKAHEAD = 0.16;
const MAX_VOICES = 90;
const MUSIC_VOICES = 60; // music gives way first, so hits always sound

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const clamp01 = (v: number) => (v > 0 ? Math.min(1, v) : 0); // also turns NaN into 0

/** D minor, eight bars. Each chord is a bass root and the notes the arp and stabs use. */
const CHORDS: { bass: number; notes: [number, number, number] }[] = [
  { bass: 38, notes: [62, 65, 69] }, // Dm
  { bass: 38, notes: [62, 65, 69] },
  { bass: 34, notes: [62, 65, 70] }, // Bb
  { bass: 36, notes: [60, 64, 67] }, // C
  { bass: 38, notes: [62, 65, 69] },
  { bass: 41, notes: [60, 65, 69] }, // F
  { bass: 43, notes: [62, 67, 70] }, // Gm
  { bass: 45, notes: [61, 64, 69] }, // A, pulling back to D
];
/** Semitones above the root for each sixteenth; -1 rests. The two patterns alternate every eight bars. */
const BASS = [
  [0, -1, 0, 0, -1, 0, 12, -1, 0, -1, 0, 0, -1, 7, 12, 0],
  [0, 0, -1, 12, 0, -1, 0, 7, 0, 0, -1, 12, 0, 10, -1, 12],
];
const ARP = [
  [0, 1, 2, 3, 2, 1, 4, 2, 0, 1, 2, 5, 4, 2, 1, 2],
  [5, 4, 2, 4, 3, 2, 1, 2, 5, 4, 3, 4, 2, 1, 0, 1],
];
const STABS = [
  [0, 6, 12],
  [3, 6, 10, 14],
];
/** D minor pentatonic from D5. Rewards climb this, so they always fit the music. */
const SCALE = [74, 77, 79, 81, 84, 86, 89, 91, 93, 96];

type Layer = 'pad' | 'bass' | 'drums' | 'hats' | 'arp' | 'stabs';
const LAYERS: Layer[] = ['pad', 'bass', 'drums', 'hats', 'arp', 'stabs'];

interface Loop {
  gain: GainNode;
  filter: BiquadFilterNode;
}

interface Rig {
  ctx: AudioContext;
  bus: GainNode;
  sfx: GainNode;
  send: GainNode;
  slow: BiquadFilterNode;
  volume: GainNode;
  duck: GainNode;
  noise: AudioBuffer;
  score: GainNode;
  layers: Record<Layer, GainNode>;
  songs: Record<Song, GainNode>;
  wind: Loop;
  whistle: Loop;
  snow: Loop;
  rumble: Loop;
  roar: Loop;
  runner: Loop;
}

interface ToneOptions {
  type?: OscillatorType;
  /** Multiply the pitch by this over the note. */
  slide?: number;
  pan?: number;
  to?: AudioNode;
  cutoff?: number;
  attack?: number;
  music?: boolean;
}

interface NoiseOptions {
  type?: BiquadFilterType;
  /** Filter frequency at the end of the burst. */
  sweep?: number;
  q?: number;
  pan?: number;
  panTo?: number;
  to?: AudioNode;
  attack?: number;
  music?: boolean;
}

export type Song = 'menu' | 'race' | 'chase';
const SONGS: Song[] = ['menu', 'race', 'chase'];
const SONG_LEVEL = 0.72;
/** Seconds of slow build to skip, so every song opens at full power. */
const SKIP: Record<Song, number> = { menu: 36, race: 22, chase: 0 };
const OVERLAP = 1.5; // seconds of crossfade where a song loops

/** The files fade out at the end. Cut before the fade and blend the tail into the start, so the loop never breathes. */
function seamless(ctx: BaseAudioContext, song: AudioBuffer, skip: number): AudioBuffer {
  const rate = song.sampleRate;
  const first = song.getChannelData(0);
  const block = Math.floor(rate * 0.1);
  const loudness = (at: number) => {
    let sum = 0;
    for (let i = at; i < at + block; i++) sum += first[i]! * first[i]!;
    return Math.sqrt(sum / block);
  };
  const usual = loudness(Math.floor(first.length * 0.6)) + loudness(Math.floor(first.length * 0.7));
  let end = first.length - block;
  while (end > first.length * 0.7 && loudness(end) < usual * 0.35) end -= block;
  const overlap = Math.floor(rate * OVERLAP);
  const start = Math.floor(rate * skip);
  const length = end - overlap - start;
  const out = ctx.createBuffer(song.numberOfChannels, length, rate);
  for (let c = 0; c < song.numberOfChannels; c++) {
    const from = song.getChannelData(c).subarray(start);
    const to = out.getChannelData(c);
    to.set(from.subarray(0, length));
    for (let i = 0; i < overlap; i++) {
      const k = ((i / overlap) * Math.PI) / 2;
      to[i] = from[i]! * Math.sin(k) + from[length + i]! * Math.cos(k);
    }
  }
  return out;
}

export class SkiAudio {
  private rig: Rig | null = null;
  private muted = false;
  private voices = 0;
  private step = 0;
  private nextStep = 0;
  private playing = false;
  private level: Record<Layer, number> = { pad: 0, bass: 0, drums: 0, hats: 0, arp: 0, stabs: 0 };
  private targets = new Map<AudioParam, number>();
  private lastWhoosh = 0;
  private nextJingle = 0;
  private lastBeat = -1;

  /** Must be called from a user gesture. */
  private levels = { music: 1, effects: 1 };

  /** The player's own mix, 0..1 each. */
  setLevels(music: number, effects: number): void {
    this.levels = { music, effects };
    this.safe(() => this.applyLevels());
  }

  private applyLevels() {
    if (!this.rig) return;
    this.aim(this.rig.score.gain, MUSIC * this.levels.music, 0.05);
    this.aim(this.rig.sfx.gain, this.levels.effects, 0.05);
  }

  private want: Song = 'menu';
  private hushed = false;
  private loops: Partial<Record<Song, AudioBuffer>> = {};
  private sources: Partial<Record<Song, AudioBufferSourceNode>> = {};

  /** Which song should be heard. Safe before `unlock`; it starts as soon as sound is allowed. */
  playMusic(song: Song, hushed = false): void {
    this.want = song;
    this.hushed = hushed;
    this.safe(() => this.mixSongs());
  }

  private async loadSongs(rig: Rig) {
    // The synthesised score plays until the art is in.
    await loadStowKitPack('default').catch(() => undefined);
    for (const song of [this.want, ...SONGS.filter((s) => s !== this.want)]) {
      try {
        const file = await fetchBig(`score_${song}.mp3`);
        this.loops[song] = seamless(rig.ctx, await rig.ctx.decodeAudioData(await file.arrayBuffer()), SKIP[song]);
        this.safe(() => this.mixSongs());
      } catch {
        /* the synthesised score carries on */
      }
    }
  }

  private mixSongs() {
    const rig = this.rig;
    if (!rig) return;
    for (const song of SONGS) {
      const buffer = this.loops[song];
      const on = this.want === song && !!buffer;
      if (on && !this.sources[song]) {
        const source = rig.ctx.createBufferSource();
        source.buffer = buffer!;
        source.loop = true;
        source.connect(rig.songs[song]);
        source.start();
        this.sources[song] = source;
      } else if (!on && this.sources[song]) {
        this.sources[song]!.stop(rig.ctx.currentTime + 1.5);
        delete this.sources[song];
      }
      this.aim(rig.songs[song].gain, on ? SONG_LEVEL * (this.hushed ? 0.35 : 1) : 0, on ? 0.4 : 0.25);
    }
  }

  unlock(): void {
    this.safe(() => {
      if (!this.rig) {
        this.rig = this.build();
        this.applyLevels();
        void this.loadSongs(this.rig);
      }
      if (this.rig.ctx.state !== 'running') this.rig.ctx.resume().catch(() => undefined);
    });
  }

  /** Returns true when sound is now off. Works before `unlock` too. */
  toggleMute(): boolean {
    this.muted = !this.muted;
    this.safe(() => {
      if (this.rig) this.aim(this.rig.volume.gain, this.muted ? 0 : VOLUME, 0.02);
    });
    return this.muted;
  }

  update(s: AudioState): void {
    const rig = this.rig;
    if (!rig) return;
    this.safe(() => {
      const on = s.active ? 1 : 0;
      const k = on * Math.min(1.4, Math.max(0, s.speed || 0) / 60);
      const carve = clamp01(Math.abs(s.carve));
      const danger = on * clamp01(s.danger);
      const tunnel = clamp01(s.tunnel);
      const slow = clamp01(s.slow);
      const surf = s.surfing ? on : 0;

      this.aim(rig.wind.gain.gain, k * k * (s.grounded ? 0.2 : 0.3) * (s.eyes ? 1.7 : 1) * (1 - tunnel * 0.35), 0.09);
      this.aim(rig.wind.filter.frequency, 260 + k * 1000 + (s.grounded ? 0 : 250), 0.1);
      // The wind starts to sing earlier and louder, so a straight schuss sounds as fast as it is.
      this.aim(rig.whistle.gain.gain, Math.max(0, k - 0.55) * (s.grounded ? 0.04 : 0.06), 0.15);
      this.aim(rig.whistle.filter.frequency, 1500 + k * 1300, 0.2);

      const skid = clamp01(s.skid ?? 0);
      // A carve hisses high and clean; a skid grinds lower and louder.
      // Powder is a soft low rush, ice a loud bright rattle that gets worse as the edge starts to judder.
      const powder = s.snow === 'powder' ? 1 : 0;
      const ice = s.snow === 'ice' ? 1 : 0;
      const judder = clamp01(s.chatter ?? 0);
      // A sledge's runners: a steady steel drone that rises with speed, sings high on ice and goes dull in powder.
      // A dug-in heel crunches through the scrape.
      const sledge = s.sledge && s.grounded && !surf ? on : 0;
      const heel = sledge * clamp01(s.heel ?? 0);
      this.aim(rig.runner.gain.gain, sledge * (0.02 + k * 0.1) * (1 - powder * 0.45 + ice * 0.6), 0.06);
      this.aim(rig.runner.filter.frequency, (520 + k * 520) * (1 - powder * 0.45 + ice * 1.4), 0.08);
      const scrape = s.grounded && !surf ? on * (heel * (0.08 + k * 0.16) + (sledge ? 0.55 : 1) * (0.012 + k * 0.045 + carve * k * 0.09 * (1 - skid)) + skid * k * 0.2 + judder * k * 0.12 + (s.braking ? 0.26 : 0)) * (1 - powder * 0.4 + ice * 0.35) : 0;
      this.aim(rig.snow.gain.gain, scrape, judder > 0.2 ? 0.015 : 0.03);
      this.aim(rig.snow.filter.frequency, (s.braking ? 1300 : 3400 - carve * 1500 * (1 - skid) - skid * 1900) * (1 - powder * 0.55 + ice * 0.4), 0.05);

      // Rumble is felt; the roar sits at 120 to 300 Hz so laptop speakers carry it as well.
      const near = Math.max(Math.pow(danger, 1.25), surf * 0.6);
      this.aim(rig.rumble.gain.gain, near * 0.65, 0.12);
      this.aim(rig.roar.gain.gain, near * 0.42, 0.12);
      this.aim(rig.roar.filter.frequency, 150 + near * 150, 0.2);

      this.aim(rig.send.gain, tunnel * 0.5, 0.15);
      this.aim(rig.slow.frequency, 380 * Math.pow(20000 / 380, slow), 0.05);

      this.music(rig, s.active && !this.loops.race, k, danger, s.raging || surf > 0, slow);
      if (s.bells && s.active) this.jingle(rig, Math.max(0, s.speed || 0), s.grounded, s.beat);
    });
  }

  /** Sleigh bells: a shake of little bells on every stride, quicker the faster the reindeer run. */
  private jingle(rig: Rig, speed: number, grounded: boolean, beat?: number) {
    const now = rig.ctx.currentTime;
    if (grounded && beat !== undefined) {
      // In time with the reindeer: one shake of the harness as each stride lands.
      if (beat === this.lastBeat) return;
      this.lastBeat = beat;
      const loud = 0.045 + Math.min(1, speed / 40) * 0.025;
      for (let i = 0; i < 5; i++)
        this.bell(
          3000 + Math.random() * 2200,
          i * 0.014 + Math.random() * 0.01,
          0.13 + Math.random() * 0.06,
          loud * (1 - i * 0.13),
        );
      // The big collar bell, every other stride.
      if (beat % 2 === 0) this.bell(1560 + Math.random() * 60, 0.01, 0.38, loud * 0.55);
      this.nextJingle = now + 0.4;
      return;
    }
    if (now < this.nextJingle) return;
    const rate = grounded ? Math.min(7, 2.2 + speed / 14) : 1.6;
    this.nextJingle = now + (1 / rate) * (0.85 + Math.random() * 0.3);
    const loud = grounded ? 0.05 : 0.035;
    for (let i = 0; i < 3; i++) {
      this.bell(2500 + Math.random() * 1300, i * 0.018 + Math.random() * 0.012, 0.16, loud * (1 - i * 0.2));
    }
  }

  /** Reindeer hooves on the snow: a soft thump and a crunch for each one. `near` 0..1 by how close the hoof is. */
  hoof(speed: number, near = 1): void {
    const hard = Math.min(1, speed / 30) * near;
    if (hard < 0.05) return;
    this.safe(() => {
      this.burst(0.07, 0.05 * hard, 320, { sweep: 120 });
      this.burst(0.035, 0.018 * hard, 2600, { type: 'highpass' });
    });
  }

  /** Two thuds in the chest. */
  heart(strength: number): void {
    this.safe(() => {
      this.tone(62, 0, 0.14, 0.34 * strength, { type: 'sine', slide: 0.6 });
      this.tone(54, 0.17, 0.16, 0.24 * strength, { type: 'sine', slide: 0.6 });
    });
  }

  // --- One-shots -------------------------------------------------------------

  land(impact: number): void {
    const hit = clamp01((impact || 0) / 25);
    this.safe(() => {
      this.burst(0.28 + hit * 0.2, 0.18 + hit * 0.34, 900, { sweep: 180 });
      this.burst(0.35, 0.05 + hit * 0.08, 3500, { type: 'highpass' });
      this.tone(130, 0, 0.22, 0.25 + hit * 0.25, { type: 'sine', slide: 0.35 });
      if (hit > 0.4) this.duck(0.55, 0.12);
    });
  }

  touch(impact: number): void {
    const hit = clamp01((impact || 0) / 25);
    this.safe(() => {
      this.burst(0.12, 0.08 + hit * 0.15, 1100, { sweep: 400 });
      this.tone(105, 0, 0.1, 0.1 + hit * 0.12, { type: 'sine', slide: 0.5 });
    });
  }

  rating(level: number): void {
    const n = Math.round(Math.max(-1, Math.min(4, level || 0)));
    this.safe(() => {
      if (n < 0) {
        this.tone(midi(62), 0, 0.16, 0.08, { slide: 0.9 });
        this.tone(midi(58), 0.1, 0.24, 0.08, { slide: 0.85 });
        return;
      }
      const count = n + 3;
      for (let i = 0; i < count; i++) this.bell(this.note(i + n), i * 0.06, 0.4, 0.1);
      if (n >= 2) {
        for (const m of [62, 69, 74]) this.tone(midi(m), count * 0.06, 0.6, 0.05, { type: 'sawtooth', cutoff: 2400 });
        this.burst(0.7, 0.04, 6000, { type: 'highpass' });
      }
    });
  }

  close(chain = 1): void {
    // Each one in a row rings a step higher.
    const lift = Math.pow(1.122, Math.min(5, chain) - 1);
    this.safe(() => {
      this.tone(880 * lift, 0, 0.13, 0.08, { type: 'sine', slide: 1.7 });
      this.burst(0.16, 0.1, 900 * lift, { type: 'bandpass', sweep: 3000, q: 1.2 });
      if (chain > 1) this.bell(this.note(4 + Math.min(5, chain)), 0.05, 0.3, 0.07);
    });
  }

  /** Tape pulled backwards: a falling sweep with a flutter on it. */
  rewind(): void {
    this.safe(() => {
      this.duck(0.4, 0.6);
      this.tone(1400, 0, 0.7, 0.07, { type: 'sawtooth', slide: 0.18, cutoff: 2400 });
      this.tone(700, 0.02, 0.68, 0.05, { type: 'square', slide: 0.22, cutoff: 1500 });
      this.burst(0.7, 0.18, 4000, { type: 'bandpass', sweep: 300, q: 2 });
    });
  }

  /** One letter of T-A-L-O-N lit: a bell that climbs with each one. */
  letter(n: number): void {
    this.safe(() => {
      this.bell(this.note(2 + n * 2), 0, 0.5, 0.12);
      this.bell(this.note(6 + n * 2), 0.06, 0.5, 0.08);
    });
  }

  /** The whole word: a chord and a roar. */
  talon(): void {
    this.safe(() => {
      for (const k of [0, 4, 7, 12]) this.bell(this.note(7 + k), k * 0.025, 1.2, 0.1);
      this.burst(0.9, 0.3, 500, { sweep: 2600 });
      this.tone(110, 0, 0.9, 0.25, { type: 'sawtooth', slide: 2.2, cutoff: 1200 });
    });
  }

  /** A coin. The run climbs the scale, and every tenth one rings a full chord. */
  coin(chain: number): void {
    const i = Math.max(0, chain - 1);
    const step = i < 14 ? i : 7 + (i % 8);
    this.safe(() => {
      this.bell(this.note(step), 0, 0.28, 0.12);
      this.tone(midi(98 + (i % 5)), 0.01, 0.05, 0.025, { type: 'sine' });
      if (chain % 10 === 0) for (const k of [0, 2, 4, 7]) this.bell(this.note(5 + k), 0.05 + k * 0.018, 0.8, 0.085);
    });
  }

  /** A body check: bone, then boom, then a rising ring that says it counted. */
  knock(): void {
    this.safe(() => {
      this.duck(0.15, 0.3);
      this.burst(0.06, 0.55, 2600, { type: 'bandpass', q: 0.6 });
      this.burst(0.5, 0.45, 900, { sweep: 120 });
      this.tone(88, 0, 0.5, 0.6, { type: 'sine', slide: 0.3 });
      this.tone(180, 0, 0.12, 0.2, { type: 'square', slide: 0.4, cutoff: 900 });
      [0, 4, 7].forEach((k, n) => this.bell(this.note(k + 2), 0.12 + n * 0.06, 0.5, 0.1));
    });
  }

  /** The eagle: a falling scream and a beat of huge wings. */
  screech(): void {
    this.safe(() => {
      this.tone(2700, 0, 0.16, 0.05, { type: 'sawtooth', slide: 1.25, cutoff: 5200 });
      this.tone(3300, 0.15, 0.75, 0.07, { type: 'sawtooth', slide: 0.5, cutoff: 5200 });
      this.burst(0.7, 0.07, 3000, { type: 'bandpass', sweep: 1500, q: 2.5 });
      for (const at of [0.1, 0.45, 0.8]) this.tone(70, at, 0.2, 0.22, { type: 'sine', slide: 0.5 });
    });
  }

  /** Arm cutting the air, whether or not it lands. */
  swing(side: number): void {
    this.safe(() => {
      this.burst(0.2, 0.26, 500, { type: 'bandpass', sweep: 2600, q: 0.8, pan: side * 0.2, panTo: side * 0.8 });
      this.tone(150, 0, 0.14, 0.14, { type: 'sine', slide: 1.8 });
    });
  }

  /** Edges letting go at the end of a drift. Bigger for a longer hold. */
  boost(power: number): void {
    const k = clamp01(power);
    this.safe(() => {
      this.burst(0.4 + k * 0.3, 0.16 + k * 0.2, 400, { type: 'bandpass', sweep: 4500, attack: 0.02 });
      this.tone(80, 0, 0.35, 0.25 + k * 0.25, { type: 'sine', slide: 2.2 });
      for (let i = 0; i < 2 + Math.round(k * 3); i++) this.bell(this.note(3 + i * 2), i * 0.045, 0.4, 0.08);
    });
  }

  /** Going past a rival. */
  overtake(): void {
    this.safe(() => {
      this.burst(0.3, 0.16, 700, { type: 'bandpass', sweep: 3200, q: 0.9 });
      this.bell(this.note(4), 0.04, 0.35, 0.1);
      this.bell(this.note(7), 0.12, 0.5, 0.12);
    });
  }

  /**
   * One syllable of a rival talking: a short pitched blip, like a cartoon voice. Vowels sit higher, and the
   * pitch wanders by the voice's spread, so a line has a tune. `pan` is where they are across the screen.
   */
  speak(voice: { pitch: number; spread: number; wave: OscillatorType }, letter: string, pan = 0): void {
    const lower = letter.toLowerCase();
    const vowel = 'aeiouy'.includes(lower);
    const code = lower.charCodeAt(0) || 0;
    const step = ((code * 7) % (voice.spread * 2 + 1)) - voice.spread + (vowel ? 2 : 0) + (letter === '!' ? 4 : letter === '?' ? 3 : 0);
    const freq = voice.pitch * Math.pow(2, step / 12);
    const shout = letter === letter.toUpperCase() && letter !== lower;
    this.safe(() => {
      this.tone(freq, 0, 0.055, (shout ? 0.05 : 0.035) * (voice.wave === 'sine' ? 1.3 : 1), { type: voice.wave, cutoff: 2400, slide: vowel ? 1.06 : 0.94, pan: Math.max(-0.8, Math.min(0.8, pan)) });
    });
  }

  click(): void {
    this.safe(() => {
      this.tone(midi(86), 0, 0.05, 0.07, { type: 'sine', slide: 1.3 });
      this.burst(0.02, 0.05, 5000, { type: 'highpass' });
    });
  }

  /** Each gate in a chain sounds one note higher. */
  gate(chain: number): void {
    const i = Math.max(0, Math.round(chain || 1) - 1);
    this.safe(() => {
      this.bell(this.note(i), 0, 0.5, 0.14);
      this.bell(this.note(i + 2), 0.07, 0.5, 0.09);
      this.burst(0.25, 0.05, 2500, { type: 'bandpass', sweep: 7000 });
    });
  }

  /** Something solid going past one ear. pan -1 left..1 right, closeness 0..1. */
  whoosh(pan: number, closeness: number): void {
    const near = clamp01(closeness);
    this.safe(() => {
      const now = this.rig?.ctx.currentTime ?? 0;
      if (now - this.lastWhoosh < 0.045) return;
      this.lastWhoosh = now;
      const side = Math.max(-1, Math.min(1, pan || 0));
      this.burst(0.16 + near * 0.1, 0.05 + near * near * 0.3, 1500 + near * 900, {
        type: 'bandpass',
        sweep: 320,
        q: 0.9,
        attack: 0.035,
        pan: side * 0.35,
        panTo: side,
      });
    });
  }

  push(): void {
    this.safe(() => {
      this.burst(0.05, 0.12, 3200, { type: 'bandpass', q: 1.5 });
      this.burst(0.26, 0.11, 1700, { type: 'bandpass', sweep: 700, attack: 0.04 });
      this.tone(150, 0, 0.06, 0.08, { type: 'sine', slide: 0.6 });
    });
  }

  jump(): void {
    this.safe(() => {
      this.tone(210, 0, 0.18, 0.12, { type: 'sine', slide: 2.3 });
      this.burst(0.2, 0.1, 700, { type: 'bandpass', sweep: 2600, q: 0.8 });
    });
  }

  /** The moment a trick starts: the air drops out from under the music. */
  dropIn(size: number): void {
    const k = clamp01(size);
    this.safe(() => {
      this.duck(0.3, 0.5);
      this.tone(140, 0, 0.7, 0.2 + k * 0.16, { type: 'sine', slide: 0.25 });
      this.burst(0.6, 0.12 + k * 0.1, 2600, { type: 'bandpass', sweep: 260, attack: 0.05, q: 0.7 });
    });
  }

  /** A landed trick: a deep hit, a crack, and a chord on top. */
  stomp(size: number): void {
    const k = clamp01(size);
    this.safe(() => {
      this.duck(0.25, 0.22);
      this.tone(92, 0, 0.75, 0.4 + k * 0.2, { type: 'sine', slide: 0.3 });
      this.burst(0.5, 0.3 + k * 0.15, 1200, { sweep: 120 });
      this.burst(0.07, 0.2, 3800, { type: 'highpass' });
      for (const m of [38, 50, 57, 62]) this.tone(midi(m), 0.02, 0.7, 0.05 + k * 0.03, { type: 'sawtooth', cutoff: 1800 });
    });
  }

  /** Somebody wants you. */
  call(): void {
    this.safe(() => {
      this.bell(this.note(4), 0, 0.35, 0.1);
      this.bell(this.note(7), 0.12, 0.5, 0.1);
    });
  }

  trick(): void {
    this.safe(() => {
      this.bell(this.note(3 + Math.floor(Math.random() * 4)), 0, 0.14, 0.07);
      this.burst(0.03, 0.05, 5500, { type: 'highpass' });
    });
  }

  smash(): void {
    this.safe(() => {
      this.duck(0.35, 0.14);
      this.burst(0.4, 0.42, 1400, { sweep: 160 });
      this.burst(0.1, 0.24, 2600, { type: 'bandpass', q: 0.7 });
      this.tone(95, 0, 0.32, 0.5, { type: 'sine', slide: 0.35 });
      this.tone(230, 0, 0.1, 0.16, { type: 'square', slide: 0.4, cutoff: 1200 });
      // Splinters landing.
      for (let i = 0; i < 5; i++) {
        this.tone(1100 + Math.random() * 2400, 0.05 + i * 0.045 + Math.random() * 0.03, 0.05, 0.045, {
          pan: Math.random() * 1.6 - 0.8,
          slide: 0.7,
        });
      }
    });
  }

  /** The nosedive save window opening: a rising tick that says now. */
  saveCue(): void {
    this.safe(() => {
      this.tone(midi(84), 0, 0.08, 0.1, { type: 'square', slide: 1.5, cutoff: 3000 });
      this.tone(midi(91), 0.07, 0.12, 0.09, { type: 'square', slide: 1.2, cutoff: 3000 });
    });
  }

  /** A saved nosedive turning into 400 km/h: a deep boom, then the air tearing. */
  sonic(): void {
    this.safe(() => {
      this.duck(0.5, 0.4);
      this.tone(55, 0, 0.9, 0.6, { type: 'sine', slide: 0.4 });
      this.burst(0.08, 0.4, 3000, { type: 'highpass' });
      this.burst(1.2, 0.3, 900, { type: 'bandpass', sweep: 5200, attack: 0.04, q: 0.6 });
      for (const m of [43, 50, 55, 62, 67]) this.tone(midi(m), 0.03, 0.9, 0.05, { type: 'sawtooth', cutoff: 2400 });
    });
  }

  /** Through lake ice into the water, or back up out of it. */
  splash(big = 1): void {
    const k = clamp01(big);
    this.safe(() => {
      this.burst(0.5 + k * 0.3, 0.35 + k * 0.15, 700, { sweep: 220, attack: 0.01 });
      this.burst(0.25, 0.22, 2400, { type: 'bandpass', sweep: 900, q: 0.8 });
      this.tone(70, 0, 0.4, 0.3 + k * 0.2, { type: 'sine', slide: 0.5 });
      for (let i = 0; i < 6; i++) this.tone(600 + Math.random() * 1400, 0.08 + i * 0.05, 0.06, 0.035, { pan: Math.random() * 1.6 - 0.8, slide: 1.6 });
    });
  }

  rage(): void {
    this.safe(() => {
      this.duck(0.4, 0.25);
      this.burst(0.5, 0.2, 300, { type: 'bandpass', sweep: 5000, attack: 0.3 });
      this.tone(70, 0, 0.6, 0.4, { type: 'sine', slide: 0.5 });
      for (const m of [50, 57, 62, 69, 74]) this.tone(midi(m), 0.02, 0.9, 0.07, { type: 'sawtooth', cutoff: 3200 });
      for (let i = 0; i < 4; i++) this.bell(this.note(i * 2), 0.05 + i * 0.05, 0.4, 0.07);
    });
  }

  crash(): void {
    this.safe(() => {
      this.duck(0.12, 0.7);
      this.burst(0.8, 0.5, 1100, { sweep: 140 });
      this.burst(0.12, 0.26, 2200, { type: 'bandpass', q: 0.6 });
      this.tone(120, 0, 0.5, 0.45, { type: 'sine', slide: 0.28 });
      this.tone(160, 0, 0.4, 0.14, { type: 'sawtooth', slide: 0.3, cutoff: 800 });
      // Skis clattering away.
      for (let i = 0; i < 4; i++) {
        this.tone(520 + Math.random() * 420, 0.22 + i * 0.13 + Math.random() * 0.06, 0.06, 0.07, {
          type: 'square',
          cutoff: 2200,
          slide: 0.8,
          pan: Math.random() * 1.2 - 0.6,
        });
      }
    });
  }

  avalancheStart(): void {
    this.safe(() => {
      this.duck(0.2, 0.8);
      // Rock splitting, then a long groan as the mountain lets go.
      this.burst(0.14, 0.42, 2400, { type: 'bandpass', q: 0.6 });
      this.burst(0.1, 0.28, 1600, { type: 'bandpass', q: 0.8 });
      this.burst(2.4, 0.4, 420, { sweep: 130, attack: 0.25 });
      this.tone(62, 0, 1.8, 0.4, { type: 'sine', slide: 0.6, attack: 0.05 });
      this.tone(190, 0.1, 1.6, 0.13, { type: 'sawtooth', slide: 0.5, cutoff: 500, attack: 0.2 });
      for (const m of [50, 56]) this.tone(midi(m), 0.15, 1.5, 0.08, { type: 'sawtooth', cutoff: 900, attack: 0.1 });
    });
  }

  avalancheImpact(): void {
    this.safe(() => {
      this.duck(0.15, 0.6);
      this.burst(1.6, 0.55, 800, { sweep: 110 });
      this.burst(0.25, 0.3, 1800, { type: 'bandpass', q: 0.5 });
      this.tone(75, 0, 1.1, 0.55, { type: 'sine', slide: 0.4 });
      this.tone(170, 0, 0.45, 0.22, { slide: 0.45 });
    });
  }

  escaped(): void {
    this.safe(() => {
      this.duck(0.45, 0.4);
      this.burst(1.2, 0.28, 900, { sweep: 120 });
      // D major: the one bright chord in the game.
      [62, 66, 69, 74, 78, 81].forEach((m, i) => {
        this.tone(midi(m), i * 0.07, 1.3, 0.06, { type: 'sawtooth', cutoff: 2600, attack: 0.02 });
        this.bell(midi(m + 12), i * 0.07, 0.7, 0.06);
      });
    });
  }

  /** App sent to the background. */
  suspend(): void {
    void this.rig?.ctx.suspend().catch(() => undefined);
  }

  resume(): void {
    void this.rig?.ctx.resume().catch(() => undefined);
  }

  dispose(): void {
    const rig = this.rig;
    this.rig = null;
    this.playing = false;
    this.voices = 0; // a closed context never reports its voices ending
    this.targets.clear();
    if (rig) this.safe(() => void rig.ctx.close().catch(() => undefined));
  }

  // --- Music -----------------------------------------------------------------

  private music(rig: Rig, active: boolean, speed: number, danger: number, hype: boolean, slow: number) {
    const now = rig.ctx.currentTime;
    const full = hype ? 1 : 0;
    const drive = clamp01((speed - 0.2) / 0.6);
    const heat = Math.max(danger, full);
    const on = active ? 1 : 0;
    const wake = 0.35 + 0.65 * slow; // drums step back in slow motion, the pad stays
    const want: Record<Layer, number> = {
      pad: 0.8 - drive * 0.35,
      bass: 0.4 + Math.max(drive, heat) * 0.6,
      drums: Math.max(drive, heat) * wake,
      hats: clamp01(Math.max(drive * 1.3 - 0.3, heat)) * wake,
      arp: clamp01(Math.max((speed - 0.55) * 1.6, heat * 0.9)),
      stabs: clamp01(Math.max(heat * 1.2 - 0.15, full)) * wake,
    };
    for (const l of LAYERS) {
      const v = on * want[l];
      this.level[l] += (v - this.level[l]) * 0.08;
      this.aim(rig.layers[l].gain, v, active ? 0.35 : 0.2);
    }

    if (!active) {
      this.playing = false;
      return;
    }
    if (!this.playing) {
      this.playing = true;
      this.step = 0;
      this.nextStep = now + 0.06;
    }
    // After a hidden tab or a long stall, skip what was missed and stay on the beat.
    if (this.nextStep < now) {
      const missed = Math.ceil((now - this.nextStep) / STEP);
      this.step += missed;
      this.nextStep += missed * STEP;
    }
    while (this.nextStep < now + LOOKAHEAD) {
      this.playStep(rig, this.nextStep - now, heat);
      this.step++;
      this.nextStep += STEP;
    }
  }

  private playStep(rig: Rig, at: number, heat: number) {
    const i = this.step % 16;
    const bar = Math.floor(this.step / 16);
    const section = Math.floor(bar / 8) % 4;
    const variant = section % 2;
    const chord = CHORDS[bar % CHORDS.length]!;
    const fill = bar % 8 === 7 && i >= 12;
    const { layers } = rig;
    const audible = (l: Layer) => this.level[l] > 0.03;

    if (audible('pad') && i === 0) {
      for (const n of chord.notes) {
        this.tone(midi(n - 12), at, STEP * 17, 0.05, { type: 'sawtooth', cutoff: 650, attack: 0.25, to: layers.pad, music: true });
      }
    }

    const semis = BASS[variant]![i]!;
    if (audible('bass') && semis >= 0) {
      const f = midi(chord.bass + semis);
      this.tone(f, at, STEP * 1.1, 0.17, { type: 'sawtooth', cutoff: 380 + heat * 900 + (i % 4 === 0 ? 250 : 0), to: layers.bass, music: true });
      this.tone(f, at, STEP, 0.14, { type: 'sine', to: layers.bass, music: true });
    }

    if (audible('drums')) {
      if (i % 4 === 0 || (fill && i === 14)) {
        this.tone(150, at, 0.16, 0.5, { type: 'sine', slide: 0.3, to: layers.drums, music: true });
        this.burst(0.012, 0.1, 3500, { type: 'highpass', to: layers.drums, music: true }, at);
      }
      if (i === 4 || i === 12 || fill) {
        this.burst(0.13, 0.2, 1900, { type: 'bandpass', q: 0.6, to: layers.drums, music: true }, at);
        this.tone(195, at, 0.08, 0.12, { slide: 0.7, to: layers.drums, music: true });
      }
    }

    if (audible('hats')) {
      const open = i % 4 === 2;
      if (open || i % 2 === 0 || heat > 0.5) {
        this.burst(open ? 0.09 : 0.028, open ? 0.065 : 0.035, 8000, { type: 'highpass', to: layers.hats, music: true }, at);
      }
    }

    // The arp sits out one section in four, so a long run keeps some air in it.
    if (audible('arp') && section !== 2) {
      const n = ARP[variant]![i]!;
      const note = chord.notes[n % 3]! + (n >= 3 ? 12 : 0) + (section === 3 ? 12 : 0);
      this.tone(midi(note), at, STEP * 1.6, 0.05, { type: 'square', cutoff: 1300 + heat * 2200, pan: i % 2 ? 0.4 : -0.4, to: layers.arp, music: true });
    }

    if (audible('stabs') && STABS[variant]!.includes(i)) {
      for (const n of chord.notes) {
        this.tone(midi(n), at, STEP * 1.5, 0.06, { type: 'sawtooth', cutoff: 2600, to: layers.stabs, music: true });
      }
    }
  }

  // --- Building blocks -------------------------------------------------------

  private note(i: number): number {
    return midi(SCALE[Math.min(SCALE.length - 1, Math.max(0, i))]!);
  }

  private bell(freq: number, at: number, dur: number, vol: number) {
    this.tone(freq, at, dur, vol);
    this.tone(freq * 2, at, dur * 0.5, vol * 0.35, { type: 'sine' });
  }

  private tone(freq: number, at: number, dur: number, vol: number, o: ToneOptions = {}) {
    const rig = this.rig;
    if (!rig || !this.room(o.music)) return;
    const t = rig.ctx.currentTime + Math.max(0, at);
    const osc = rig.ctx.createOscillator();
    osc.type = o.type ?? 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t + dur);
    this.voice(rig, osc, t, dur, vol, o.attack ?? 0.004, o.cutoff ? this.lowpass(rig, o.cutoff) : null, o.to, o.pan);
  }

  private burst(dur: number, vol: number, freq: number, o: NoiseOptions = {}, at = 0) {
    const rig = this.rig;
    if (!rig || !this.room(o.music)) return;
    const t = rig.ctx.currentTime + Math.max(0, at);
    const src = rig.ctx.createBufferSource();
    src.buffer = rig.noise;
    src.loop = true;
    src.loopStart = Math.random(); // so repeated hits are never identical
    src.loopEnd = rig.noise.duration;
    const filter = rig.ctx.createBiquadFilter();
    filter.type = o.type ?? 'lowpass';
    filter.Q.value = o.q ?? 0.7;
    filter.frequency.setValueAtTime(freq, t);
    if (o.sweep) filter.frequency.exponentialRampToValueAtTime(o.sweep, t + dur);
    this.voice(rig, src, t, dur, vol, o.attack ?? 0.003, filter, o.to, o.pan, o.panTo);
  }

  private voice(
    rig: Rig,
    src: OscillatorNode | AudioBufferSourceNode,
    t: number,
    dur: number,
    vol: number,
    attack: number,
    filter: BiquadFilterNode | null,
    to: AudioNode = rig.sfx,
    pan?: number,
    panTo?: number,
  ) {
    const gain = rig.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(attack, dur * 0.8));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const chain: AudioNode[] = [src];
    if (filter) chain.push(filter);
    chain.push(gain);
    if (pan !== undefined && typeof rig.ctx.createStereoPanner === 'function') {
      const p = rig.ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, t);
      if (panTo !== undefined) p.pan.linearRampToValueAtTime(panTo, t + dur);
      chain.push(p);
    }
    chain.push(to);
    for (let i = 1; i < chain.length; i++) chain[i - 1]!.connect(chain[i]!);
    this.voices++;
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
      for (const n of chain) if (n !== to) n.disconnect();
    };
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private lowpass(rig: Rig, freq: number): BiquadFilterNode {
    const f = rig.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    return f;
  }

  /** A suspended context never ends its voices, so nothing may pile up in it. */
  private room(music = false): boolean {
    return this.rig?.ctx.state === 'running' && this.voices < (music ? MUSIC_VOICES : MAX_VOICES);
  }

  /** Dip the music under a hit, then let it swell back. */
  private duck(depth: number, hold: number) {
    const rig = this.rig;
    if (!rig) return;
    const t = rig.ctx.currentTime;
    const g = rig.duck.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(depth, t, 0.012);
    g.setTargetAtTime(1, t + hold, 0.22);
  }

  /** Glide a parameter, skipping repeats so the automation list stays short. */
  private aim(param: AudioParam, value: number, time: number) {
    const rig = this.rig;
    if (!rig || !Number.isFinite(value)) return;
    const last = this.targets.get(param);
    if (last !== undefined && Math.abs(last - value) <= Math.max(1e-4, Math.abs(last) * 0.015)) return;
    this.targets.set(param, value);
    const t = rig.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(value, t, time);
  }

  /** Sound is never worth crashing the game over. */
  private safe(run: () => void) {
    try {
      run();
    } catch {
      /* ignore */
    }
  }

  private build(): Rig {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const gain = (value: number, to?: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = value;
      if (to) g.connect(to);
      return g;
    };

    const volume = gain(this.muted ? 0 : VOLUME, ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(volume);
    const slow = ctx.createBiquadFilter();
    slow.type = 'lowpass';
    slow.frequency.value = 20000;
    slow.connect(limiter);
    const bus = gain(1, slow);
    const sfx = gain(1, bus);
    const score = gain(MUSIC, bus);
    const duck = gain(1, score);

    // Tunnel: a short icy reverb plus a slap off the far wall.
    const send = gain(0);
    sfx.connect(send);
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(ctx, 1.6);
    send.connect(reverb);
    reverb.connect(gain(0.9, bus));
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.17;
    const feedback = gain(0.32, echo);
    send.connect(echo);
    echo.connect(feedback);
    echo.connect(gain(0.4, bus));

    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const loop = (type: BiquadFilterType, freq: number, q: number, rate = 1): Loop => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = gain(0, sfx);
      src.connect(filter);
      filter.connect(g);
      src.start();
      return { gain: g, filter };
    };

    const layer = () => gain(0, duck);
    return {
      ctx, bus, sfx, send, slow, volume, score, duck, noise,
      layers: { pad: layer(), bass: layer(), drums: layer(), hats: layer(), arp: layer(), stabs: layer() },
      songs: { menu: layer(), race: layer(), chase: layer() },
      wind: loop('bandpass', 400, 0.8),
      whistle: loop('bandpass', 1800, 9, 0.9),
      snow: loop('highpass', 3000, 0.5),
      rumble: loop('lowpass', 95, 0.9, 0.6),
      roar: loop('bandpass', 180, 0.8, 0.75),
      runner: loop('bandpass', 700, 2.2, 0.8),
    };
  }

  private impulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return buffer;
  }
}
