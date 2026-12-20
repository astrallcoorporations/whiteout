import * as THREE from 'three';
import { goldAt, goldIndex } from './terrain';

const BEHIND = 2;
const COUNT = 52;
const FLIGHT = 0.24; // seconds from the snow to your chest
const FLYING = 10;

/** The gold line: spinning pickups with a soft halo, bright enough to steer by from far away. */
export class GoldView {
  readonly group = new THREE.Group();
  private coins: THREE.InstancedMesh;
  private halos: THREE.Points;
  private spots = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  /** Through your own eyes a caught coin would fill the view, so it just goes. */
  eyes = false;
  private taken = new Set<number>();
  /** Where each caught coin was, measured from the rider, so it travels with them. */
  private flying: { from: THREE.Vector3; t: number; fresh: boolean }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();

  constructor() {
    const coin = new THREE.CylinderGeometry(0.34, 0.34, 0.09, 22).rotateX(Math.PI / 2);
    this.coins = new THREE.InstancedMesh(
      coin,
      new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xff9500, emissiveIntensity: 0.85, roughness: 0.28, metalness: 0.35 }),
      COUNT + FLYING,
    );
    this.coins.frustumCulled = false;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,196,40,0.85)');
    glow.addColorStop(0.35, 'rgba(255,160,20,0.3)');
    glow.addColorStop(1, 'rgba(255,140,0,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    const geo = new THREE.BufferGeometry().setAttribute('position', this.spots);
    this.halos = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 1.5, transparent: true, depthWrite: false, fog: false }),
    );
    this.halos.frustumCulled = false;
    this.group.add(this.coins, this.halos);
  }

  take(id: number): THREE.Vector3 | null {
    this.taken.add(id);
    const g = goldAt(id);
    if (!g) return null;
    if (this.flying.length < FLYING) this.flying.push({ from: new THREE.Vector3(g.x, g.y, -g.s), t: 0, fresh: true });
    return this.p.set(g.x, g.y, -g.s);
  }

  reset() {
    this.taken.clear();
    this.flying.length = 0;
  }

  update(distance: number, time: number, dt: number, chest: THREE.Vector3) {
    const first = Math.max(0, goldIndex(distance) - BEHIND);
    for (let i = 0; i < COUNT; i++) {
      const g = goldAt(first + i);
      const show = g && !this.taken.has(g.id);
      // Grow in at the far end instead of popping.
      // Gone as soon as you are past one, so it never fills the lens.
      const size = show ? Math.min(1, (COUNT - i) / 6) * THREE.MathUtils.clamp((g.s - distance + 0.3) / 2.5, 0, 1) : 0;
      const y = show && size > 0 ? g.y + Math.sin(time * 3 + g.id) * 0.08 : -1e5;
      this.p.set(show ? g.x : 0, y, show ? -g.s : 0);
      this.e.set(0, time * 2.6 + i * 0.35, 0);
      this.coins.setMatrixAt(i, this.m.compose(this.p, this.q.setFromEuler(this.e), this.s.setScalar(Math.max(1e-4, size))));
      this.spots.setXYZ(i, this.p.x, this.p.y, this.p.z);
    }
    for (const f of this.flying) {
      if (f.fresh) f.from.sub(chest).clampLength(0, 1.6);
      f.fresh = false;
      f.t += dt / FLIGHT;
    }
    this.flying = this.flying.filter((f) => f.t < 1);
    for (let i = 0; i < FLYING; i++) {
      const f = this.flying[i];
      const k = f ? f.t * f.t : 0;
      // Swell for an instant, then shrink into the rider.
      const size = f && !this.eyes ? 0.6 * (1 + Math.sin(Math.min(1, f.t * 2.5) * Math.PI) * 0.7) * (1 - k) : 0;
      if (f) this.p.copy(chest).addScaledVector(f.from, 1 - k);
      else this.p.set(0, -1e5, 0);
      if (f) this.p.y += Math.sin(f.t * Math.PI) * 0.8;
      this.e.set(0, time * 22 + i, 0);
      this.coins.setMatrixAt(COUNT + i, this.m.compose(this.p, this.q.setFromEuler(this.e), this.s.setScalar(Math.max(1e-4, size))));
    }
    this.coins.instanceMatrix.needsUpdate = this.spots.needsUpdate = true;
  }

  dispose() {
    for (const o of [this.coins, this.halos]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }
}
