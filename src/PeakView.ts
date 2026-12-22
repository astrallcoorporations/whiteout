import * as THREE from 'three';
import { wobble } from './world/build';
import { PEAK_HEIGHT, PEAK_RUN, peakShape, rimHeight, trackCenter, zoneAt, type Peak } from './terrain';
import { zoneOf } from './zones';

const STEP_S = 1.5;
const STEP_X = 1;
const HALF = 15;
const BACK = 12;

/** The mountain that bursts out of the run. Built at full height under the snow, then pushed up through it. */
export class PeakView {
  readonly group = new THREE.Group();
  private at = NaN;

  /** `material` is the snow the rest of the run is made of. */
  update(peak: Peak | null, rise: number, material: THREE.Material) {
    if (!peak) {
      this.clear();
      return;
    }
    if (peak.s !== this.at) this.raise(peak, material);
    this.group.visible = rise > 0;
    this.group.position.y = (rise - 1) * (PEAK_HEIGHT + 14);
  }

  clear() {
    for (const o of this.group.children) (o as THREE.Mesh).geometry.dispose();
    this.group.clear();
    this.at = NaN;
  }

  private raise(peak: Peak, material: THREE.Material) {
    this.clear();
    this.at = peak.s;
    const zone = zoneOf(zoneAt(peak.s));
    const snow = new THREE.Color(zone.snow);
    const rock = new THREE.Color(zone.rock).multiplyScalar(0.9);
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
    const rows = Math.round((PEAK_RUN + BACK) / STEP_S);
    const cols = Math.round((HALF * 2) / STEP_X);
    const from = peak.s - PEAK_RUN;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= rows; i++) {
      for (let k = 0; k <= cols; k++) {
        const s = from + i * STEP_S;
        const p = point(s, k * STEP_X - HALF);
        pos.push(p.x, p.y, p.z);
        // Laid out like the run, so the tracks carry on up the face.
        uv.push((p.x - trackCenter(s)) / 10, -s / 30);
        if (i < rows && k < cols) {
          const at = i * (cols + 1) + k;
          index.push(at, at + 1, at + cols + 1, at + 1, at + cols + 2, at + cols + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const up = geo.getAttribute('normal');
    const color: number[] = [];
    for (let v = 0; v < up.count; v++) {
      const dx = Math.abs((v % (cols + 1)) * STEP_X - HALF);
      const face = dx < 5.5 && from + Math.floor(v / (cols + 1)) * STEP_S < peak.s;
      // Snow holds where the rock is flat enough.
      const c = snow.clone().lerp(rock, face ? 0 : THREE.MathUtils.smoothstep(0.72 - up.getY(v), 0, 0.16));
      color.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  dispose() {
    this.clear();
  }
}
