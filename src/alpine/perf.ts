import type { Quality } from './types';

/** Times the graphics chip where the browser allows it, and picks how sharp the picture can be. */
export class Pace {
  private gl: WebGL2RenderingContext;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private open: WebGLQuery | null = null;
  private wait: WebGLQuery[] = [];
  /** Smoothed milliseconds. */
  gpu = 0;
  cpu = 0;
  frame = 16;
  scale = 1;
  private hold = 1.5;
  private slowFor = 0;
  private easyFor = 0;
  private frames: number[] = [];
  /** How sharp it was before the last step up, and how long ago that was. */
  private from = 0;
  private sinceUp = Infinity;
  /** Seconds of ease before trying sharper again. Doubles each time that turns out to be too much. */
  private patience = 1.5;

  constructor(gl: WebGL2RenderingContext, private range: () => [number, number]) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.ext;
  }

  begin() {
    if (!this.ext || this.wait.length > 3) return;
    this.open = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.open!);
  }

  end() {
    if (!this.open || !this.ext) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.wait.push(this.open);
    this.open = null;
  }

  /** Loading, a new place, a tab coming back: what it measures for a moment says nothing about the machine. */
  settle(seconds = 2) {
    this.hold = Math.max(this.hold, seconds);
    this.slowFor = this.easyFor = 0;
    this.frames.length = 0;
    this.gpu = this.beatWas = 0;
    this.frame = 14;
  }

  /** `target` is the frame time to stay under, in milliseconds. */
  step(dt: number, cpu: number, target: number, quality: Quality): boolean {
    const { gl, ext } = this;
    this.sinceUp += dt;
    this.frame += (dt * 1000 - this.frame) * 0.06;
    this.cpu += (cpu - this.cpu) * 0.06;
    this.frames.push(dt * 1000);
    if (this.frames.length > 300) this.frames.shift();
    while (ext && this.wait.length) {
      const q = this.wait[0]!;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const bad = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
      const ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
      if (!bad && ms < 200) this.gpu = this.gpu ? this.gpu + (ms - this.gpu) * 0.1 : ms;
      gl.deleteQuery(q);
      this.wait.shift();
    }
    this.hold -= dt;
    if (this.hold > 0 || quality === 'high') return false;
    const [low, high] = this.range();
    // Judge by the chip's own time when it is known. Frame time alone cannot tell a slow chip from a 60 Hz screen.
    const chip = this.gpu > 0 ? Math.max(this.gpu, this.cpu) / target : this.frame / Math.max(target, 17.2);
    // But the chip's clock leaves things out. If frames come late on a screen that can go faster, and the chip is busy, believe the frames.
    const beat = this.beat();
    const late = this.gpu > target * 0.7 && this.frames.length > 60 ? this.frame / Math.max(target * 1.045, beat * 1.06) : 0;
    const load = Math.max(chip, late > 1.02 ? late : 0);
    this.slowFor = load > 0.93 ? this.slowFor + dt : 0;
    this.easyFor = chip < 0.72 && this.frame < beat * 1.12 ? this.easyFor + dt : 0;
    if (this.slowFor > 0.35 && this.scale > low) {
      // Straight to where it should fit, then leave it alone for a while.
      const back = this.sinceUp < 12;
      this.patience = back ? Math.min(90, this.patience * 2.5) : 1.5;
      this.scale = Math.max(low, back ? Math.min(this.from, this.scale * 0.94) : this.scale * Math.max(0.8, Math.sqrt(0.82 / load)));
      this.hold = 1.2;
      this.slowFor = 0;
      return true;
    }
    if (this.easyFor > this.patience && this.scale < high) {
      this.from = this.scale;
      this.sinceUp = 0;
      this.scale = Math.min(high, this.scale * Math.min(1.3, Math.max(1.04, Math.sqrt(0.8 / Math.max(chip, 0.1)))));
      this.hold = 1.2;
      this.easyFor = 0;
      return true;
    }
    return false;
  }

  /** The screen's own beat, as near as the quickest frames can tell. */
  private beat() {
    if (++this.beatAge > 30 || !this.beatWas) {
      this.beatAge = 0;
      const f = [...this.frames].sort((a, b) => a - b);
      this.beatWas = f[Math.floor(f.length * 0.1)] ?? 16.7;
    }
    return this.beatWas;
  }
  private beatAge = 0;
  private beatWas = 0;

  /** Frame times: the average, and the slow end that people feel. */
  report() {
    const f = [...this.frames].sort((a, b) => a - b);
    const at = (p: number) => f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0;
    return { average: f.reduce((a, b) => a + b, 0) / (f.length || 1), p95: at(0.95), p99: at(0.99), worst: f[f.length - 1] ?? 0 };
  }
}
