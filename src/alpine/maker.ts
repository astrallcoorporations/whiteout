import * as THREE from 'three';
import type { Skier } from '../Skier';
import { snowOf, type Alps } from './alps';
import { DROPS, type Course } from './course';
import { along } from './alps';
import { LIMITS, PIECES, clamp, cleanTitle, gatesOf, problemWith, type CustomMap, type Piece, type PieceKind } from './custom';
import type { AlpineEvents, Light, MakerApi, MakerState, Pin, Region } from './types';
import type { View } from './view';

type Tool = PieceKind | 'start';
type Emit = <K extends 'maker' | 'pins'>(event: K, data: AlpineEvents[K]) => void;

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const STEP = Math.PI / 12;
const TAP = 7; // px a press may wander and still be a tap
const FOV = 46;
const VERTS = 24000;
const ORANGE = [3.2, 1.05, 0.22] as const;
const NAVY = [0.03, 0.09, 0.34] as const;
const RED = [2.8, 0.2, 0.14] as const;

/** Lines drawn on the snow: footprints, headings and the way down. One mesh, filled again whenever something moves. */
class Chalk {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(VERTS * 3);
  private ink = new Float32Array(VERTS * 4);
  private n = 0;
  constructor(private height: (x: number, z: number) => number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('ink', new THREE.BufferAttribute(this.ink, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: 'attribute vec4 ink; varying vec4 vInk; void main(){ vInk = ink; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'precision highp float; varying vec4 vInk; void main(){ gl_FragColor = vInk; }',
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 80;
    this.mesh.visible = false;
  }

  begin() {
    this.n = 0;
  }

  /** Through these spots, lying on the snow. \`dash\` in metres, 0 for unbroken. */
  line(at: [number, number][], wide: number, color: readonly [number, number, number], alpha: number, dash = 0) {
    let gone = 0;
    for (let i = 0; i < at.length - 1; i++) {
      const [ax, az] = at[i]!;
      const [bx, bz] = at[i + 1]!;
      const far = Math.hypot(bx - ax, bz - az);
      if (far < 0.01) continue;
      const parts = Math.max(1, Math.ceil(far / (dash || 2.5)));
      const nx = (-(bz - az) / far) * wide * 0.5;
      const nz = ((bx - ax) / far) * wide * 0.5;
      for (let k = 0; k < parts; k++, gone++) {
        if (dash && gone % 2) continue;
        if (this.n + 6 > VERTS) return;
        const p = (t: number, s: number) => {
          const x = ax + (bx - ax) * t;
          const z = az + (bz - az) * t;
          this.pos.set([x + nx * s, this.height(x, z) + 0.3, z + nz * s], this.n * 3);
          this.ink.set([...color, alpha], this.n * 4);
          this.n++;
        };
        const a = k / parts;
        const b = (k + 1) / parts;
        p(a, -1), p(a, 1), p(b, -1), p(b, -1), p(a, 1), p(b, 1);
      }
    }
  }

  end() {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n);
    g.getAttribute('position').needsUpdate = g.getAttribute('ink').needsUpdate = true;
    this.mesh.visible = this.n > 0;
  }
}

/**
 * Building a map: a camera that flies over the live mountain, and hands to put things on it.
 * Every change is made to the real snow, so what you see is what you will ride.
 */
export class Maker implements MakerApi {
  readonly look = new THREE.Vector3();
  private to = { x: 0, z: 0, far: 90, yaw: 0, pitch: 0.6 };
  private at = { x: 0, z: 0, far: 90, yaw: 0, pitch: 0.6 };
  private map!: CustomMap;
  private tool: Tool | null = null;
  private toolSize = 1;
  private spin = 0;
  private chosen: Piece | 'start' | null = null;
  private past: string[] = [];
  /** The map as it was last ridden clean. Undo back to it and it still counts. */
  private rode: { map: string; time: number } | null = null;
  private future: string[] = [];
  private chalk: Chalk;
  private keys = new Set<string>();
  private fingers = new Map<number, { x: number; y: number }>();
  private press: { x: number; y: number; moved: boolean; grab: Piece | 'start' | null; orbit: boolean; from: string } | null = null;
  private pinch: { far: number; turn: number } | null = null;
  private hover: { x: number; z: number } | null = null;
  private mouse: { x: number; y: number } | null = null;
  private dirty = true;
  private lastFar = 0;
  /** The mouse has gone somewhere new with nothing held down. */
  private moved = false;
  private live = false;
  private ray = new THREE.Raycaster();
  private stand = new THREE.Vector3();

  constructor(private box: HTMLElement, private alps: Alps, private view: View, private course: Course, private skier: Skier, private emit: Emit) {
    this.chalk = new Chalk((x, z) => alps.field.height(x, z));
    alps.scene.add(this.chalk.mesh);
  }

  // --- Coming and going ---

  open(map: CustomMap) {
    // Back from trying it out: everything where it was left, and every change can still be undone.
    const back = !!this.map && JSON.stringify([this.map.start, this.map.pieces, this.map.light]) === JSON.stringify([map.start, map.pieces, map.light]);
    this.map = structuredClone(map);
    this.rode = map.time ? { map: this.snap(), time: map.time } : null;
    this.tool = this.chosen = null;
    if (!back) {
      this.past = [];
      this.future = [];
    }
    if (!this.live) {
      this.live = true;
      const b = this.box;
      b.addEventListener('pointerdown', this.down);
      b.addEventListener('wheel', this.wheel, { passive: false });
      b.addEventListener('contextmenu', this.quiet);
      window.addEventListener('pointermove', this.move);
      window.addEventListener('pointerup', this.up);
      window.addEventListener('pointercancel', this.up);
      window.addEventListener('blur', this.letGo);
    }
    if (!back) this.visit('start');
    Object.assign(this.at, this.to);
    this.look.y = 0;
    this.show();
    this.tell();
  }

  close() {
    if (!this.live) return;
    this.live = false;
    this.box.style.cursor = '';
    this.letGo();
    this.chalk.mesh.visible = false;
    const b = this.box;
    b.removeEventListener('pointerdown', this.down);
    b.removeEventListener('wheel', this.wheel);
    b.removeEventListener('contextmenu', this.quiet);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
    window.removeEventListener('blur', this.letGo);
  }

  private quiet = (e: Event) => e.preventDefault();
  private letGo = () => {
    this.keys.clear();
    this.fingers.clear();
    this.press = this.pinch = null;
  };

  get state(): MakerState {
    const c = this.chosen;
    const kind = c === 'start' ? 'start' : (c?.kind ?? null);
    const spec = c && c !== 'start' ? PIECES[c.kind] : null;
    return {
      map: this.map,
      tool: this.tool,
      chosen: kind && { kind, name: spec?.name ?? 'Start', share: spec && c !== 'start' && spec.sizes[1] > spec.sizes[0] ? (c!.size - spec.sizes[0]) / (spec.sizes[1] - spec.sizes[0]) : null, turns: spec?.turns ?? true },
      undo: this.past.length > 0,
      redo: this.future.length > 0,
      gates: gatesOf(this.map).length,
      problem: problemWith(this.map),
    };
  }

  private tell() {
    this.emit('maker', this.state);
  }

  // --- Changing the map ---

  private snap = () => JSON.stringify({ start: this.map.start, pieces: this.map.pieces, light: this.map.light });

  private get proven() {
    return this.rode && this.rode.map === this.snap() ? this.rode.time : 0;
  }

  /** Do something to the map that can be taken back. */
  private change(work: () => void, before = this.snap()) {
    work();
    if (this.snap() === before) return this.tell();
    this.past.push(before);
    if (this.past.length > 80) this.past.shift();
    this.future = [];
    this.map.time = this.proven;
    this.show();
    this.tell();
  }

  /** Put what the map says on the mountain. */
  private show() {
    void this.alps.build(this.map);
    this.course.set({ mode: 'custom', region: 'forest-run', ride: 'skis', intensity: 'normal', light: this.map.light, map: this.map });
    this.alps.buried.reset(true);
    this.alps.feathers.reset(false);
    const { start } = this.map;
    this.stand.set(start.x, this.alps.field.height(start.x, start.z), start.z);
    this.dirty = true;
  }

  private walk(from: string[], to: string[]) {
    const was = from.pop();
    if (!was) return;
    to.push(this.snap());
    const s = JSON.parse(was) as Pick<CustomMap, 'start' | 'pieces' | 'light'>;
    const light = s.light !== this.map.light;
    Object.assign(this.map, s);
    this.map.time = this.proven;
    this.chosen = null;
    if (light) void this.alps.setLight(s.light);
    this.show();
    this.tell();
  }
  undo = () => this.walk(this.past, this.future);
  redo = () => this.walk(this.future, this.past);

  use(tool: Tool | null, size = 1) {
    this.tool = tool;
    this.toolSize = size;
    this.spin = 0;
    if (tool) this.chosen = null;
    this.dirty = true;
    this.tell();
  }

  turn(by: number) {
    const c = this.chosen;
    if (this.tool || !c) {
      this.spin += by * STEP;
      this.dirty = true;
      return;
    }
    this.change(() => {
      const p = c === 'start' ? this.map.start : c;
      p.yaw = wrap(p.yaw + by * STEP);
    });
  }

  resize(by: number) {
    const c = this.chosen;
    const kind = this.tool ?? (c === 'start' ? 'start' : c?.kind);
    if (!kind || kind === 'start') return;
    const [lo, hi] = PIECES[kind].sizes;
    const next = (v: number) => clamp(v + (by * (hi - lo)) / 8, lo, hi);
    if (this.tool) {
      this.toolSize = next(this.toolSize);
      this.dirty = true;
    } else if (c && c !== 'start') this.change(() => (c.size = next(c.size)));
  }

  remove() {
    const c = this.chosen;
    if (!c || c === 'start') return;
    this.change(() => {
      this.map.pieces = this.map.pieces.filter((p) => p !== c);
      this.chosen = null;
    });
  }

  clear() {
    this.change(() => {
      this.map.pieces = [];
      this.chosen = null;
    });
  }

  name(name: string) {
    this.map.name = cleanTitle(name);
    this.tell();
  }

  light(light: Light) {
    this.change(() => (this.map.light = light));
    void this.alps.setLight(light);
  }

  visit(region: Region['id'] | 'start') {
    const s = this.map.start;
    if (region === 'start') Object.assign(this.to, { x: s.x - Math.sin(s.yaw) * 34, z: s.z - Math.cos(s.yaw) * 34, yaw: s.yaw });
    else {
      const d = DROPS[region];
      Object.assign(this.to, { x: along(d.z) + d.off, z: d.z - 40, yaw: 0 });
    }
    this.to.yaw = this.at.yaw + wrap(this.to.yaw - this.at.yaw);
    this.to.far = region === 'start' ? 90 : 150;
    this.to.pitch = 0.6;
  }

  zoom(by: number) {
    this.to.far = clamp(this.to.far * Math.exp(by), 24, 900);
  }

  private get full() {
    const n = (k: PieceKind) => this.map.pieces.filter((p) => p.kind === k).length;
    return this.map.pieces.length >= LIMITS.pieces || (this.tool === 'gate' && n('gate') >= LIMITS.gates) || (this.tool === 'surprise' && n('surprise') >= LIMITS.surprises);
  }

  private place(x: number, z: number) {
    const { tool } = this;
    if (!tool || !this.alps.solidGround(x, z)) return;
    const yaw = wrap(this.alps.fall(x, z) + this.spin);
    if (tool === 'start') {
      this.change(() => (this.map.start = { x, z, yaw }));
      this.tool = null;
      this.chosen = 'start';
      this.dirty = true;
      return this.tell();
    }
    if (this.full) return;
    const piece: Piece = { kind: tool, x, z, yaw, size: this.toolSize };
    this.change(() => {
      this.map.pieces.push(piece);
      this.chosen = piece;
    });
  }

  // --- Hands ---

  key(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.type === 'keyup') return void this.keys.delete(e.code);
    if (e.ctrlKey || e.metaKey) {
      if (e.code === 'KeyZ') e.shiftKey ? this.redo() : this.undo();
      else if (e.code === 'KeyY') this.redo();
      else return;
      return e.preventDefault();
    }
    switch (e.code) {
      case 'Escape':
        // Puts down whatever is in hand. The way out is a button: nobody leaves by accident.
        if (this.tool) return this.use(null);
        this.chosen = null;
        this.dirty = true;
        return this.tell();
      case 'KeyQ':
        return this.turn(1);
      case 'KeyE':
        return this.turn(-1);
      case 'Equal':
      case 'NumpadAdd':
      case 'KeyX':
        return this.resize(1);
      case 'Minus':
      case 'NumpadSubtract':
      case 'KeyZ':
        return this.resize(-1);
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        return this.remove();
    }
    if (/^(Arrow|Key[WASD]|Shift)/.test(e.code)) {
      if (e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
    }
  }

  /** The spot on the snow under this point of the screen. */
  private pick(px: number, py: number): { x: number; z: number } | null {
    const r = this.box.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2), this.view.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const { field } = this.alps;
    let t = 0;
    let was = 0;
    for (let i = 0; i < 400; i++) {
      const gap = o.y + d.y * t - field.height(o.x + d.x * t, o.z + d.z * t);
      if (gap < 0) {
        let a = was;
        let b = t;
        for (let k = 0; k < 18; k++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m < field.height(o.x + d.x * m, o.z + d.z * m)) b = m;
          else a = m;
        }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      was = t;
      t += Math.max(0.6, gap * 0.45);
      if (t > 4000) break;
    }
    return null;
  }

  /** What is standing under this point: whatever is nearest on screen, or whose footprint it falls in. */
  private find(px: number, py: number): Piece | 'start' | null {
    const r = this.box.getBoundingClientRect();
    const ground = this.pick(px, py);
    let best: Piece | 'start' | null = null;
    let least = 1;
    const v = new THREE.Vector3();
    const test = (p: { x: number; z: number }, reach: number, who: Piece | 'start') => {
      v.set(p.x, this.alps.field.height(p.x, p.z) + 1.5, p.z).project(this.view.camera);
      if (v.z > 1) return;
      const near = Math.hypot((v.x * 0.5 + 0.5) * r.width - (px - r.left), (0.5 - v.y * 0.5) * r.height - (py - r.top)) / 30;
      // A big piece gives way to a small one standing on it.
      const inside = ground ? 0.35 + reach * 0.65 : 9;
      const d = Math.min(near, inside);
      if (d < least) {
        least = d;
        best = who;
      }
    };
    const { start } = this.map;
    const g = ground ?? { x: 1e9, z: 1e9 };
    test(start, Math.hypot(g.x - start.x, g.z - start.z) / 3, 'start');
    for (const p of this.map.pieces) test(p, this.reach(p, g), p);
    return best;
  }

  /** How far out from the middle of a piece this spot is: 1 at its edge. */
  private reach(p: Piece, g: { x: number; z: number }): number {
    const dx = g.x - p.x;
    const dz = g.z - p.z;
    const k = snowOf(p)[0];
    if (!k || k.shape === 'mound' || k.shape === 'bowl') return Math.hypot(dx, dz) / this.wide(p);
    const across = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
    const ahead = -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
    // A jump is built up behind its lip. The others lie round their middle.
    const from = k.shape ? ahead : ahead + k.length / 2;
    return Math.max(Math.abs(across) / (k.width / 2 + 1.5), Math.abs(from) / (k.length / 2 + 2));
  }

  private wide(p: Piece): number {
    const k = snowOf(p)[0];
    if (k) return k.shape === 'mound' || k.shape === 'bowl' ? k.length * 0.8 : Math.max(5, k.width * 0.8);
    return { gate: 7 * p.size, grove: 13 * p.size, glade: 20 * p.size, cabin: 6, surprise: 4.5 }[p.kind as string] ?? 3;
  }

  private down = (e: PointerEvent) => {
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (this.fingers.size === 2) {
      // A second finger: zoom and turn, and forget whatever the first one was doing.
      if (this.press?.grab && this.press.moved) this.show();
      this.press = null;
      this.pinch = this.span();
      return;
    }
    const orbit = e.button === 2 || e.button === 1;
    if (e.button === 1) e.preventDefault();
    const grab = orbit || this.tool ? null : this.find(e.clientX, e.clientY);
    this.press = { x: e.clientX, y: e.clientY, moved: false, grab, orbit, from: this.snap() };
  };

  private span() {
    const [a, b] = [...this.fingers.values()];
    return { far: Math.hypot(b!.x - a!.x, b!.y - a!.y), turn: Math.atan2(b!.y - a!.y, b!.x - a!.x) };
  }

  private move = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId);
    if (e.pointerType === 'mouse') this.mouse = this.box.contains(e.target as Node) || f ? { x: e.clientX, y: e.clientY } : null;
    if (!f) return void (this.dirty = this.moved = true);
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    if (this.fingers.size === 2 && this.pinch) {
      const now = this.span();
      this.to.far = clamp((this.to.far * this.pinch.far) / Math.max(20, now.far), 24, 900);
      this.to.yaw += wrap(now.turn - this.pinch.turn);
      this.pan(dx / 2, dy / 2);
      this.pinch = now;
      return;
    }
    const p = this.press;
    if (!p) return;
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP) return;
    p.moved = true;
    if (p.orbit) {
      this.to.yaw -= dx * 0.006;
      this.to.pitch = clamp(this.to.pitch + dy * 0.005, 0.2, 1.5);
    } else if (p.grab) {
      const at = this.pick(e.clientX, e.clientY);
      if (at) this.hover = at;
      this.chosen = p.grab;
      this.dirty = true;
    } else this.pan(dx, dy);
  };

  private pan(dx: number, dy: number) {
    const { to, at } = this;
    const k = (2 * at.far * Math.tan((FOV * Math.PI) / 360)) / this.box.clientHeight;
    const across = -dx * k;
    const ahead = (dy * k) / Math.max(0.45, Math.sin(at.pitch));
    this.shift(to, across, ahead);
  }

  private shift(o: { x: number; z: number; yaw: number }, across: number, ahead: number) {
    const c = Math.cos(o.yaw);
    const s = Math.sin(o.yaw);
    o.x = clamp(o.x + c * across - s * ahead, -1700, 1800);
    o.z = clamp(o.z - s * across - c * ahead, -2560, 2560);
  }

  private up = (e: PointerEvent) => {
    if (!this.fingers.delete(e.pointerId)) return;
    if (this.pinch) {
      if (this.fingers.size < 2) this.pinch = null;
      return;
    }
    const p = this.press;
    this.press = null;
    if (!p || e.type === 'pointercancel') return;
    if (p.moved) {
      const { grab } = p;
      const to = this.hover;
      if (grab && to && this.alps.solidGround(to.x, to.z)) {
        this.change(() => {
          const it = grab === 'start' ? this.map.start : grab;
          // Turned to the new slope by as much as it was off the old one.
          const off = wrap(it.yaw - this.alps.fall(it.x, it.z));
          Object.assign(it, { x: to.x, z: to.z, yaw: wrap(this.alps.fall(to.x, to.z) + off) });
          this.chosen = grab;
        }, p.from);
      }
      this.hover = null;
      this.dirty = true;
      return;
    }
    if (p.orbit) return this.use(null);
    if (this.tool) {
      const at = this.pick(e.clientX, e.clientY);
      if (at) this.place(at.x, at.z);
      return;
    }
    this.chosen = p.grab;
    this.dirty = true;
    this.tell();
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom(clamp(e.deltaY, -240, 240) * 0.0014);
  };

  // --- Every frame ---

  step(dt: number, time: number) {
    const { to, at, keys, view, alps } = this;
    const has = (...c: string[]) => Number(c.some((k) => keys.has(k)));
    const rate = to.far * (has('ShiftLeft', 'ShiftRight') ? 1.9 : 0.8) * dt;
    const across = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
    const ahead = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
    if (across || ahead) this.shift(to, across * rate, ahead * rate);
    const k = 1 - Math.exp(-11 * dt);
    for (const f of ['x', 'z', 'far', 'yaw', 'pitch'] as const) at[f] += (to[f] - at[f]) * k;
    const { field } = alps;
    const y = field.base(at.x, at.z);
    this.look.set(at.x, this.look.y ? this.look.y + (y - this.look.y) * (1 - Math.exp(-8 * dt)) : y, at.z);
    if (Math.abs(this.look.y - y) > 60) this.look.y = y;
    const cam = view.camera;
    const flat = Math.cos(at.pitch) * at.far;
    cam.position.set(at.x + Math.sin(at.yaw) * flat, this.look.y + Math.sin(at.pitch) * at.far, at.z + Math.cos(at.yaw) * flat);
    cam.position.y = Math.max(cam.position.y, field.height(cam.position.x, cam.position.z) + 3);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.fov = cam.aspect < 1 ? FOV * 1.35 : FOV;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // Whoever is going to ride it, waiting at the start.
    const s = this.map.start;
    this.skier.pose({ position: this.stand, yaw: s.yaw, pitch: 0, roll: 0, stand: 1, steer: 0, brake: 0, air: 0, tuck: 0, pushPhase: -1, speed: 0, kick: 0, dip: 0, cheer: -1, time }, dt);

    if (this.tool && this.mouse && !this.press?.moved) {
      const was = this.hover;
      this.hover = this.pick(this.mouse.x, this.mouse.y);
      if (was?.x !== this.hover?.x || was?.z !== this.hover?.z) this.dirty = true;
    } else if (!this.press?.grab) this.hover = null;
    if (this.moved) {
      this.moved = false;
      this.box.style.cursor = this.tool ? 'crosshair' : this.mouse && !this.press && this.find(this.mouse.x, this.mouse.y) ? 'grab' : '';
    }
    if (this.dirty || Math.abs(this.lastFar - at.far) > at.far * 0.04) this.draw();
    this.pins();
  }

  private draw() {
    this.dirty = false;
    this.lastFar = this.at.far;
    const { chalk, map, hover } = this;
    const thin = clamp(this.at.far * 0.0034, 0.16, 2.4);
    chalk.begin();
    const gates = gatesOf(map);
    if (gates.length) chalk.line([map.start, ...gates].map((p) => [p.x, p.z]), thin * 1.2, NAVY, 0.75, clamp(this.at.far * 0.03, 2.5, 14));
    const c = this.chosen;
    // Snow on snow hardly shows from above. A faint edge says where each shape is.
    for (const p of map.pieces) if (p !== c && (snowOf(p).length || p.kind === 'glade')) this.foot(p, thin * 0.8, NAVY, 0.38);
    const moving = this.press?.moved && this.press.grab ? this.press.grab : null;
    if (c && !moving) this.foot(c === 'start' ? { kind: 'start', ...map.start, size: 1 } : c, thin * 1.5, ORANGE);
    if (moving && hover) {
      const it = moving === 'start' ? { kind: 'start' as const, ...map.start, size: 1 } : moving;
      const off = it.yaw - this.alps.fall(it.x, it.z);
      this.foot({ ...it, ...hover, yaw: this.alps.fall(hover.x, hover.z) + off }, thin * 1.6, this.alps.solidGround(hover.x, hover.z) ? ORANGE : RED);
    } else if (this.tool && hover) {
      const ok = this.alps.solidGround(hover.x, hover.z) && !(this.tool !== 'start' && this.full);
      this.foot({ kind: this.tool, ...hover, yaw: this.alps.fall(hover.x, hover.z) + this.spin, size: this.toolSize }, thin * 1.6, ok ? ORANGE : RED);
    }
    chalk.end();
  }

  /** The room something takes on the snow, and the way it faces. */
  private foot(p: { kind: Tool; x: number; z: number; yaw: number; size: number }, wide: number, ink: readonly [number, number, number], show = 1) {
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const at = (across: number, ahead: number): [number, number] => [p.x + c * across - s * ahead, p.z - s * across - c * ahead];
    const box = (w: number, from: number, to: number, a = 1, dash = 0) => this.chalk.line([at(-w, from), at(w, from), at(w, to), at(-w, to), at(-w, from)], wide, ink, a * show, dash);
    const ring = (r: number, a = 1) => this.chalk.line(Array.from({ length: 41 }, (_, i) => at(Math.cos((i * Math.PI) / 20) * r, Math.sin((i * Math.PI) / 20) * r)), wide, ink, a * show);
    const arrow = (from: number, to: number) => {
      const h = Math.min(4, (to - from) * 0.4);
      this.chalk.line([at(0, from), at(0, to)], wide, ink, show);
      this.chalk.line([at(-h * 0.7, to - h), at(0, to), at(h * 0.7, to - h)], wide, ink, show);
    };
    if (p.kind === 'start') {
      ring(3);
      return arrow(3, 12);
    }
    const piece = p as Piece;
    const k = snowOf(piece)[0];
    switch (p.kind) {
      case 'jump':
        box(k!.width / 2, -k!.length, 0);
        arrow(0, k!.length * 0.9);
        // Where you come down, going fast enough.
        return box(k!.width / 2, k!.length * 1.15, k!.length * 3.1, 0.55, Math.max(2, wide * 3));
      case 'roller':
        box(k!.width / 2, -k!.length / 2, k!.length / 2);
        return arrow(k!.length / 2, k!.length / 2 + 8);
      case 'pipe':
        box(k!.width * 0.56, -k!.length / 2, k!.length / 2);
        return arrow(k!.length / 2, k!.length / 2 + 9);
      case 'gate':
        this.chalk.line([at(-6.5 * p.size, 0), at(6.5 * p.size, 0)], wide, ink, 1);
        return arrow(0, 8);
      case 'mound':
      case 'bowl':
        ring(k!.length);
        return ring(k!.length * 0.45, 0.5);
      case 'cabin':
      case 'rock':
      case 'flag':
        ring(this.wide(piece));
        return arrow(this.wide(piece), this.wide(piece) + 4);
      default:
        return ring(this.wide(piece));
    }
  }

  private pins() {
    const out: Pin[] = [];
    const cam = this.view.camera;
    const v = new THREE.Vector3();
    const pin = (p: { x: number; z: number }, high: number, text: string, tone: Pin['tone']) => {
      v.set(p.x, this.alps.field.height(p.x, p.z) + high, p.z);
      if (v.distanceTo(cam.position) > 1600) return;
      v.project(cam);
      if (v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05) out.push({ x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5, text, tone });
    };
    pin(this.map.start, 2.6, 'Start', 'start');
    const gates = gatesOf(this.map);
    gates.forEach((g, i) => pin(g, i === gates.length - 1 ? 7 : 3.4, i === gates.length - 1 ? 'Finish' : String(i + 1), i === gates.length - 1 ? 'finish' : 'gate'));
    this.emit('pins', out);
  }
}
