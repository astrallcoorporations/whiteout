import * as THREE from 'three';
import { rimHeight, trackCenter } from '../terrain';
import { wobble } from './build';

const STEP = 15; // metres between rows, fine enough to follow a cliff
const BEHIND = 12; // rows
const ROWS = 92;
/** Metres either side of the run. The middle ones only matter past the end of the real ground. */
const OUT = [0, 30, 60, 80, 96, 116, 140, 168, 200, 236, 276, 320, 368, 420, 476, 536, 600, 670, 750, 840, 950];
const COLS = OUT.length * 2 - 1;
const EDGE = 80; // where the real ground is about to stop

/**
 * The rest of the mountain range: coarse ground carrying on from the edge of the run out to the horizon, so there is
 * no edge of the world to see from up in the air. Nobody ever stands on it.
 */
export class Range {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

  /** `ground` is whatever the run itself is made of, so the rock and snow carry straight on. */
  constructor(private detailed: number, ground: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    const count = ROWS * COLS;
    for (const name of ['position', 'color']) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < ROWS - 1; i++) {
      for (let j = 0; j < COLS - 1; j++) {
        const a = i * COLS + j;
        const c = a + COLS;
        idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
    // No ski tracks out there: every corner reads the same speck of the sheet.
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, ground);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  /** Lay it out around `from`, the first metre of real ground there is. */
  place(from: number, snow: THREE.Color, rock: THREE.Color) {
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    const start = Math.floor(from / STEP) * STEP - BEHIND * STEP;
    for (let i = 0; i < ROWS; i++) {
      const s = start + i * STEP;
      const mid = trackCenter(s);
      const edges = [-1, 1].map((side) => rimHeight(mid + side * EDGE, -s));
      const covered = s > from - STEP && s < from + this.detailed - STEP;
      for (let j = 0; j < COLS; j++) {
        const k = j - (OUT.length - 1);
        const off = Math.sign(k) * OUT[Math.abs(k)]!;
        const far = Math.abs(off);
        const x = mid + off;
        let y: number;
        if (far <= EDGE) {
          // Out of sight under the real ground, or standing in for it further on.
          y = rimHeight(x, -s) - (covered ? (far < EDGE ? 45 : 3) : 0);
        } else {
          const edge = edges[off > 0 ? 1 : 0]!;
          const d = far - EDGE;
          // Over the shoulder, down into the next valley, then up into peaks of its own.
          const shoulder = 34 * Math.sin(Math.min(1, d / 90) * Math.PI * 0.5) - 120 * THREE.MathUtils.smoothstep(d, 60, 300);
          const ridge = 1 - Math.abs(wobble(x * 0.0021 + 3, off > 0 ? 1 : 7, s * 0.0023));
          // Sharp crests on the big shapes, with teeth along them.
          const crest = 1 - Math.abs(wobble(x * 0.0062 + 9, off > 0 ? 4 : 2, s * 0.0068));
          const tooth = 1 - Math.abs(wobble(x * 0.017, 5, s * 0.019));
          const up = THREE.MathUtils.smoothstep(d, 60, 420);
          y = edge - 3 + shoulder + up * (Math.pow(Math.max(0, ridge), 2.4) * 250 - 90 + Math.pow(Math.max(0, crest), 2.2) * 120) + tooth * tooth * Math.min(38, d * 0.13);
        }
        pos.setXYZ(i * COLS + j, x, y, -s);
      }
    }
    this.mesh.geometry.computeVertexNormals();
    const nor = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const bare = THREE.MathUtils.smoothstep(0.78 - nor.getY(v) + wobble(pos.getX(v) * 0.03, 1, pos.getZ(v) * 0.03) * 0.06, 0, 0.16);
      col.setXYZ(v, THREE.MathUtils.lerp(snow.r, rock.r, bare), THREE.MathUtils.lerp(snow.g, rock.g, bare), THREE.MathUtils.lerp(snow.b, rock.b, bare));
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
