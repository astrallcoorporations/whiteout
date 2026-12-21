import * as THREE from 'three';
import type { Eagle } from './Eagle';
import type { SkiPhysics } from './SkiPhysics';
import { height } from './terrain';

/** How hard the chase is, from the top of the mountain (0) to the bottom (1). */
const lerp = THREE.MathUtils.lerp;
const tune = (k: number) => ({
  /** Seconds of stalking between attacks. */
  rest: lerp(6.5, 2.6, k),
  /** Seconds of warning: the screech and the climb. */
  warn: lerp(1.25, 0.65, k),
  /** Seconds from the top of the dive to the snow. */
  dive: lerp(1.7, 1.15, k),
  /** Share of the dive spent still steering at you. Early on it commits at once; later you have to time the carve. */
  lockAt: lerp(0, 0.5, k),
  /** Metres either side the talons reach. */
  reach: lerp(2.1, 2.7, k),
});

/** First attack this long after the start, so the run gets going first. */
const OPENER = 3.5;
/** A fall gives it an opening, but not an unfair one. */
const AFTER_FALL = 1.6;
/** Clear the snow by this much and the talons close on air. */
const HEADROOM = 3.2;
/** Missed by less than this past its reach: a close call worth more. */
const SHAVE = 1.4;

export type Strike = { caught: true } | { caught: false; by: number; close: boolean };

/** Eagle chase: picks when the eagle attacks, where it aims, and whether it got you. */
export class EagleChase {
  /** Where the talons are going, painted on the snow. */
  readonly marker = new THREE.Group();
  dodged = 0;
  closeCalls = 0;
  caught = false;
  private rest = OPENER;
  private reach = 2.1;
  private ring: THREE.Mesh;
  private disc: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private discMat: THREE.MeshBasicMaterial;

  constructor() {
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xff3d4f, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.discMat = new THREE.MeshBasicMaterial({ color: 0x0b1630, transparent: true, depthWrite: false, opacity: 0 });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), this.ringMat);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), this.discMat);
    for (const m of [this.ring, this.disc]) {
      m.renderOrder = 3;
      m.frustumCulled = false;
    }
    this.marker.add(this.disc, this.ring);
    this.marker.visible = false;
  }

  reset() {
    this.dodged = this.closeCalls = 0;
    this.caught = false;
    this.rest = OPENER;
    this.marker.visible = false;
  }

  /** You went down: it is coming, soon. */
  fell() {
    this.rest = Math.min(this.rest, AFTER_FALL);
  }

  /** One fixed step of the hunt. Returns true on the step the eagle starts its warning climb. */
  step(dt: number, me: SkiPhysics, eagle: Eagle, progress: number): boolean {
    if (this.caught) return false;
    if (eagle.stalking) {
      this.rest -= dt;
      if (this.rest > 0 || me.dead) return false;
      const t = tune(progress);
      this.reach = t.reach;
      this.rest = t.rest * (0.85 + Math.random() * 0.3);
      eagle.strike(t.warn, t.dive, t.lockAt);
      this.aim(me, eagle);
      return true;
    }
    if (eagle.striking && !eagle.locked) this.aim(me, eagle);
    return false;
  }

  /** Lead the target: wherever you will be when the talons land, if you keep going as you are. */
  private aim(me: SkiPhysics, eagle: Eagle) {
    const t = Math.min(3, eagle.toStrike);
    const x = me.x + me.vx * t;
    const z = me.z + me.vz * t;
    eagle.target.set(x, height(x, z), z);
  }

  /** The talons reach the snow. Did they find you? */
  judge(me: SkiPhysics, at: THREE.Vector3): Strike {
    const by = Math.hypot(me.x - at.x, me.z - at.z) - this.reach;
    const above = me.y - at.y > HEADROOM;
    if (by < 0 && !above) {
      this.caught = true;
      this.marker.visible = false;
      return { caught: true };
    }
    const close = by < SHAVE;
    this.dodged++;
    if (close) this.closeCalls++;
    return { caught: false, by: Math.max(0, by), close };
  }

  /** Paint the strike zone: it tightens and darkens as the dive comes in, and flashes once it has locked. */
  draw(eagle: Eagle, time: number) {
    const k = eagle.diveShare;
    this.marker.visible = k >= 0 && !this.caught;
    if (!this.marker.visible) return;
    const at = eagle.target;
    this.marker.position.set(at.x, at.y + 0.08, at.z);
    const size = this.reach * (1.8 - 0.8 * k);
    this.marker.scale.setScalar(size);
    const locked = eagle.locked;
    this.ringMat.color.setHex(locked ? 0xff3d4f : 0xffd23f);
    this.ringMat.opacity = locked ? 0.65 + 0.35 * Math.sin(time * 40) : 0.75;
    this.discMat.opacity = 0.15 + 0.4 * k;
  }

  /** 0..1: how close the next strike is. */
  threat(eagle: Eagle): number {
    if (eagle.striking) return Math.max(0.35, 1 - eagle.toStrike / 3);
    return eagle.stalking ? Math.max(0, 0.3 - this.rest * 0.05) : 0;
  }
}
