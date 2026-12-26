import * as THREE from 'three';
import type { Alps } from './alps';
import { OVERLOOK } from './alps';
import type { Rider } from './rider';
import type { MenuView } from './types';

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const mix = THREE.MathUtils.lerp;
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** Behind the menus: where the camera stands and looks, in metres from the rider on the overlook. */
const STANDS: Record<MenuView, { from: [number, number, number]; to: [number, number, number]; fov: number }> = {
  play: { from: [-1.7, 2.35, 7.4], to: [-1.1, -1.4, -30], fov: 47 },
  mountain: { from: [-7.5, 7.5, 13], to: [3, -2, -60], fov: 54 },
  customise: { from: [1.35, 1.45, -3.7], to: [0.95, 1.0, 0], fov: 38 },
  progression: { from: [-4.6, 1.5, 5.2], to: [6, 5.5, -30], fov: 50 },
  multiplayer: { from: [3.6, 1.6, 5.2], to: [-17.5, 3.4, -23], fov: 50 },
  settings: { from: [-6, 3.6, 7], to: [-12, 6, -40], fov: 52 },
};

/** The one camera: behind the rider on the snow, or standing on the overlook behind the menus. */
export class View {
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.25, 15000);
  private look = new THREE.Vector3();
  private at = new THREE.Vector3();
  private yaw = 0;
  private roll = 0;
  private fov = 60;
  private far = 1;
  private shakeLeft = 0;
  private shakeHard = 0;
  private lift = 0;
  shake = 1;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private fresh = true;
  private clock = 0;
  /** Metres ahead of the rider that it looks, and 0..1 of the way round to looking back. */
  private ahead = 6.5;
  private turn = 0;
  /** How far back it stands: close, as it comes, or well back. */
  private stand = 1;

  constructor(private alps: Alps) {}

  cut() {
    this.fresh = true;
  }

  /** The next of the three places to ride from. */
  step() {
    this.stand = this.stand === 1 ? 1.45 : this.stand > 1 ? 0.72 : 1;
  }

  /** Which way it is looking. */
  get facing(): number {
    return this.yaw;
  }

  kick(hard: number, time = 0.28) {
    if (hard < this.shakeHard * (this.shakeLeft / 0.3)) return;
    this.shakeHard = hard;
    this.shakeLeft = time;
  }

  menu(view: MenuView, dt: number, tall: number) {
    this.clock += dt;
    const s = STANDS[view];
    const y = tall;
    const c = Math.cos(OVERLOOK.yaw);
    const n = Math.sin(OVERLOOK.yaw);
    const place = (v: [number, number, number], out: THREE.Vector3) => out.set(OVERLOOK.x + v[0] * c + v[2] * n, y + v[1], OVERLOOK.z - v[0] * n + v[2] * c);
    // Portrait screens stand further back, or the rider fills them.
    const back = Math.max(1, 1.25 / Math.max(0.5, this.camera.aspect));
    const from = place([s.from[0] * back, s.from[1] * mix(1, back, 0.4), s.from[2] * back], this.a);
    const to = place(s.to, this.b);
    const breath = this.clock;
    from.x += Math.sin(breath * 0.21) * 0.09;
    from.y = Math.max(from.y, this.alps.field.height(from.x, from.z) + 1.2) + Math.sin(breath * 0.33) * 0.045;
    const k = this.fresh ? 1 : damp(2.1, dt);
    this.at.lerp(from, k);
    this.look.lerp(to, k);
    this.fov = mix(this.fov, s.fov, k);
    this.fresh = false;
    this.camera.position.copy(this.at);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.look);
    this.lens(this.fov);
  }

  /** `share` 0..1 of the way through the drop-in, 1 while riding. `down` is a rider who has fallen, seen from `wide` metres. */
  chase(r: Rider, dt: number, share: number, down: { at: THREE.Vector3; wide: number } | null, behind = false) {
    this.clock += dt;
    const { field } = this.alps;
    const cam = this.camera;
    const speed = r.speed;
    const fast = THREE.MathUtils.smoothstep(speed, 8, 46);
    const flat = Math.hypot(r.vel.x, r.vel.z);
    // Follow where they are going, leaning a little toward where the skis point.
    const going = flat > 1.5 ? Math.atan2(-r.vel.x, -r.vel.z) : r.yaw;
    const want = going + (r.grounded ? wrap(r.yaw - going) * (r.drifting ? 0.16 : 0.35) - r.lean * 0.06 : 0);
    if (this.fresh) this.yaw = want;
    // Drift slowly round someone who is down. Back on their skis, swing in behind them again.
    if (down) this.yaw += 0.26 * dt;
    else this.yaw += wrap(want - this.yaw) * damp(r.grounded ? 6.5 : 3, dt);
    this.turn = this.fresh ? Number(behind) : mix(this.turn, Number(behind), damp(9, dt));
    const back = down ? down.wide : mix(4.1, 5.3, fast) * this.stand + (r.burning ? 0.7 : 0) + (r.grounded ? 0 : Math.min(2.4, r.airTime * 1.6)) + this.turn * 2.4;
    this.far = this.fresh ? back : mix(this.far, back, damp(3.5, dt));
    this.ahead = this.fresh ? 6.5 : mix(this.ahead, down ? 0.4 : 6.5, damp(3, dt));
    const target = down?.at ?? r.at;
    const round = this.yaw + this.turn * Math.PI;
    const c = Math.cos(round);
    const s = Math.sin(round);
    // A touch to one side of the rider, further out as they lean the other way.
    const side = 0.55 + r.lean * 0.75;
    const steep = r.grounded ? (r.normal.x * -s + r.normal.z * -c) : 0.18;
    const high = mix(1.75 * (0.55 + this.stand * 0.45) + fast * 0.15 + Math.max(0, steep) * 2.1 + (down ? (down.wide - 5) * 0.22 : 0), -0.35, this.turn);
    const from = this.a.set(target.x + s * this.far - c * side, target.y + high, target.z + c * this.far + s * side);
    const floor = field.drawn(from.x, from.z) + 0.75;
    this.lift = this.fresh ? Math.max(0, floor - from.y) : mix(this.lift, Math.max(0, floor - from.y), damp(floor > from.y + this.lift ? 16 : 4, dt));
    from.y += this.lift;
    const look = this.ahead;
    const to = this.b.set(target.x - s * look + c * r.lean * 0.7, target.y + (down ? 0.35 : 1.45) + this.turn * 0.7 - Math.max(0, steep) * look * 0.5, target.z - c * look - s * r.lean * 0.7);
    if (this.fresh) {
      this.at.copy(from);
      this.look.copy(to);
    } else {
      // Tight on the ground so the rider never swims about, looser up and down so bumps do not nod the view.
      const kx = damp(22, dt);
      const ky = damp(r.grounded ? 9 : 14, dt);
      this.at.set(mix(this.at.x, from.x, kx), mix(this.at.y, from.y, ky), mix(this.at.z, from.z, kx));
      this.look.set(mix(this.look.x, to.x, kx), mix(this.look.y, to.y, ky), mix(this.look.z, to.z, kx));
    }
    this.at.y = Math.max(this.at.y, field.drawn(this.at.x, this.at.z) + 0.5);
    this.fresh = false;
    cam.position.copy(this.at);
    if (share < 1) {
      // Swing down from above and behind.
      const k = 1 - share;
      const e = k * k * (3 - 2 * k);
      cam.position.x += s * 15 * e + c * 7 * e;
      cam.position.y += 6.5 * e;
      cam.position.z += c * 15 * e - s * 7 * e;
      cam.position.y = Math.max(cam.position.y, field.height(cam.position.x, cam.position.z) + 1);
    }
    this.roll = mix(this.roll, r.grounded ? -r.lean * 0.055 * fast : 0, damp(5, dt));
    cam.up.set(Math.sin(this.roll) * c, Math.cos(this.roll), -Math.sin(this.roll) * s);
    cam.lookAt(this.look);
    if (this.shakeLeft > 0) {
      this.shakeLeft -= dt;
      const k = this.shakeHard * Math.max(0, this.shakeLeft / 0.3) * this.shake;
      const t = this.clock;
      cam.position.x += Math.sin(t * 61) * k * 0.07;
      cam.position.y += Math.sin(t * 73 + 1) * k * 0.09;
      cam.rotateZ(Math.sin(t * 53 + 2) * k * 0.012);
    }
    const buzz = r.grounded ? fast * 0.006 * this.shake : 0;
    cam.position.y += Math.sin(this.clock * 47) * buzz;
    this.fov = mix(this.fov, mix(51, 71, fast) + (r.burning ? 8 : r.drifting ? 3 : r.tucked ? 2 : 0), damp(r.burning ? 6 : 3, dt));
    this.lens(this.fov);
  }

  private lens(fov: number) {
    const cam = this.camera;
    // Keep the width of the view on tall screens.
    const wide = cam.aspect < 1.2 ? (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1.9, 1.2 / cam.aspect)) * 360) / Math.PI : fov;
    if (Math.abs(cam.fov - wide) > 0.01) {
      cam.fov = wide;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }
}
