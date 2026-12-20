import * as THREE from 'three';
import { Build, wobble } from './world/build';
import { PEAK_HEIGHT, PEAK_RUN, peakShape, rimHeight, zoneAt, type Peak } from './terrain';
import { zoneOf } from './zones';

const STEP_S = 3;
const STEP_X = 1.5;
const HALF = 15;
const BACK = 12;

/** The mountain that bursts out of the run. Built at full height under the snow, then pushed up through it. */
export class PeakView {
  readonly group = new THREE.Group();
  private at = NaN;
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

  update(peak: Peak | null, rise: number) {
    if (!peak) {
      this.clear();
      return;
    }
    if (peak.s !== this.at) this.raise(peak);
    this.group.visible = rise > 0;
    this.group.position.y = (rise - 1) * (PEAK_HEIGHT + 14);
  }

  clear() {
    for (const o of this.group.children) (o as THREE.Mesh).geometry.dispose();
    this.group.clear();
    this.at = NaN;
  }

  private raise(peak: Peak) {
    this.clear();
    this.at = peak.s;
    const zone = zoneOf(zoneAt(peak.s));
    const snow = new THREE.Color(zone.snow);
    const rock = new THREE.Color(zone.rock).multiplyScalar(0.9);
    const b = new Build();
    const point = (s: number, dx: number) => {
      const x = peak.x + dx;
      const tall = peakShape(x, s);
      // Only the flanks are rough. The face you ski has to match what you ride on.
      const side = Math.abs(dx);
      const rough = side > 5.5 || s > peak.s ? Math.min(1, tall / 3) : 0;
      // Crags shoulder up on both sides of the face, highest near the summit.
      const climb = Math.max(0, 1 - Math.abs(s - peak.s + 5) / 34);
      const shoulder = Math.max(0, 1 - Math.abs(side - 9) / 3.6);
      const jag = 0.55 + 0.45 * Math.abs(wobble(dx * 0.31, 1.7, s * 0.23));
      const crag = shoulder * climb * jag * 13;
      const y = rimHeight(x, -s) + tall + crag + wobble(x * 0.5, tall * 0.3, s * 0.4) * rough * 1.2;
      return new THREE.Vector3(x, y + (tall + crag > 0.05 ? 0.02 : -0.6), -s);
    };
    for (let s = peak.s - PEAK_RUN; s < peak.s + BACK; s += STEP_S) {
      for (let dx = -HALF; dx < HALF; dx += STEP_X) {
        const [a, c, d, e] = [point(s, dx), point(s, dx + STEP_X), point(s + STEP_S, dx), point(s + STEP_S, dx + STEP_X)];
        const face = Math.abs(dx + STEP_X / 2) < 5.5 && s < peak.s;
        // Snow holds where the rock is flat enough.
        const cover = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
          const up = Math.abs(q.clone().sub(p).cross(r.clone().sub(p)).normalize().y);
          return face || up > 0.62 ? snow : rock;
        };
        b.tri(a, c, d, cover(a, c, d));
        b.tri(c, e, d, cover(c, e, d));
      }
    }
    const mesh = new THREE.Mesh(b.geometry(), this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  dispose() {
    this.clear();
    this.material.dispose();
  }
}
