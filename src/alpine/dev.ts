// Play the mountain on its own while it is being built. Not part of the game.
import { AlpineGame } from './AlpineGame';
import { along } from './alps';
const q = new URLSearchParams(location.search);
const g = new AlpineGame(document.getElementById('v') as HTMLDivElement);
(window as unknown as { g: AlpineGame }).g = g;
g.wear({ jacket: 0x1f4f9c, trim: 0x2a5fae, trousers: 0xb8651f });
g.on('state', (s) => (document.title = s));
g.on('perf', (p) => ((window as unknown as { p: unknown }).p = p));
g.on('feed', (f) => console.log('feed', f.label, f.points));
const light = (q.get('light') ?? 'golden') as 'golden';
if (q.get('mode')) g.start({ mode: q.get('mode') as 'freeride', region: (q.get('region') ?? 'alpine-peaks') as 'alpine-peaks', ride: (q.get('ride') ?? 'skis') as 'skis', intensity: 'normal', light, challenge: q.get('challenge') ?? undefined });
else g.menu('play', undefined, light);
const w = window as unknown as Record<string, unknown>;
/** Run the clock by hand: `n` frames of `dt`, drawing only the last. */
w['step'] = (n: number, dt = 1 / 60, draw = true) => {
  g.frozen = true;
  for (let i = 0; i < n; i++) g.update(dt);
  if (draw) g.draw();
  return g.state;
};
/** Stand the camera somewhere and draw once. */
w['look'] = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 50) => {
  g.frozen = true;
  const c = g.view.camera;
  c.position.set(x, y, z);
  c.up.set(0, 1, 0);
  c.lookAt(tx, ty, tz);
  c.fov = fov;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  const f = g.rider.at;
  for (let i = 0; i < 40; i++) g.alps.update(0, c, g.state === 'menu' ? g['was'] : f, 50, 720);
  g['fade'] = 0;
  g.draw();
};
/** True cost of a frame, waiting for the chip to finish each one. */
w['bench'] = (n = 60, dt = 1 / 60) => {
  g.frozen = true;
  const gl = g.renderer.getContext() as WebGL2RenderingContext;
  const px = new Uint8Array(4);
  const cpu: number[] = [];
  const all: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    g.update(dt);
    g.draw();
    const b = performance.now();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    all.push(performance.now() - a);
    cpu.push(b - a);
  }
  const s = (v: number[]) => { const q = [...v].sort((x, y) => x - y); return { avg: +(v.reduce((x, y) => x + y, 0) / n).toFixed(2), p50: +q[n >> 1]!.toFixed(2), p95: +q[Math.floor(n * 0.95)]!.toFixed(2), max: +q[n - 1]!.toFixed(2) }; };
  return { cpu: s(cpu), frame: s(all), calls: g['calls'], tris: g['triangles'], size: g['size'].toArray(), chunks: g.alps.counts };
};
/** Ski itself: long linked turns down the middle, a jump now and then. */
w['ski'] = (wide = 0.8, every = 3.4) => {
  let t = 0;
  g.autopilot = (_, input) => {
    t += 1 / 60;
    const r = g.rider;
    const z = r.at.z - 40;
    const want = Math.atan2(-(along(z) - r.at.x), 40) + Math.sin((t / every) * Math.PI * 2) * wide;
    const off = Math.atan2(Math.sin(want - r.yaw), Math.cos(want - r.yaw));
    input.steer = r.grounded ? Math.max(-1, Math.min(1, -off * 2.2)) : 0;
    input.tuck = false;
    input.brake = false;
    input.jump = false;
  };
};
