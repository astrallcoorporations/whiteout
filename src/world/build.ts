import * as THREE from 'three';

export type Tint = number | THREE.Color | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color);

const p = new THREE.Vector3();
const n = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Repeatable 0..1 noise for layout decisions. */
export const rnd = (i: number): number => {
  const v = Math.sin(i * 91.7 + 47.3) * 24634.6345;
  return v - Math.floor(v);
};

/** Cheap smooth 3D wobble in about -1..1. Same point in, same value out, so displaced meshes stay closed. */
export const wobble = (x: number, y: number, z: number): number =>
  (Math.sin(x * 2.1 + y * 1.3 + 0.7) + Math.sin(y * 2.7 - z * 1.9 + 2.1) + Math.sin(z * 2.3 + x * 1.7 + 4.2)) / 3 +
  (Math.sin(x * 5.3 - z * 4.1) + Math.sin(y * 6.1 + x * 3.7)) * 0.17;

/** Collects coloured triangles from many shapes into one geometry, so a whole structure is one draw call. */
export class Build {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];

  get triangles(): number {
    return this.pos.length / 9;
  }

  /** `gain` above 1 makes HDR colours that bloom. `flat` recomputes hard-edged normals. */
  add(geo: THREE.BufferGeometry, tint: Tint, m?: THREE.Matrix4, gain = 1, flat = false): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (flat || !g.getAttribute('normal')) g.computeVertexNormals();
    const gp = g.getAttribute('position');
    const gn = g.getAttribute('normal');
    if (m) nm.getNormalMatrix(m);
    const fixed = typeof tint === 'function' ? null : new THREE.Color(tint);
    for (let i = 0; i < gp.count; i++) {
      p.fromBufferAttribute(gp, i);
      n.fromBufferAttribute(gn, i);
      if (m) {
        p.applyMatrix4(m);
        n.applyMatrix3(nm).normalize();
      }
      const c = fixed ?? (tint as (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color)(p, n);
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(c.r * gain, c.g * gain, c.b * gain);
    }
    g.dispose();
    geo.dispose();
    return this;
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb = ca, cc = ca): this {
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
    for (const [v, k] of [[a, ca], [b, cb], [c, cc]] as const) {
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(k.r, k.g, k.b);
    }
    return this;
  }

  /** A box beam between two points. */
  beam(a: THREE.Vector3, b: THREE.Vector3, thick: number, tint: Tint, gain = 1): this {
    const d = b.clone().sub(a);
    const len = d.length();
    const m = new THREE.Matrix4().compose(
      a.clone().addScaledVector(d, 0.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
      new THREE.Vector3(1, 1, 1),
    );
    return this.add(new THREE.BoxGeometry(thick, len, thick), tint, m, gain);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
  );
