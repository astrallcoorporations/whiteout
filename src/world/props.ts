import * as THREE from 'three';
import type { Zone } from '../zones';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Build, at, rnd, wobble } from './build';

/** Shared corners and soft normals. */
function smoothed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-3);
  g.computeVertexNormals();
  return g;
}

const lin = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

/** Conifer, about 6 m tall at scale 1. Branch tips droop, snow sits on the upper side of every tier. */
export function treeGeometry(zone: Zone, detailed: boolean): THREE.BufferGeometry {
  const b = new Build();
  b.add(new THREE.CylinderGeometry(0.15, 0.27, 1.7, detailed ? 7 : 4, 1, true), 0x4a3226, at(0, 0.6, 0));
  const tiers = detailed ? 7 : 4;
  const points = detailed ? 16 : 8;
  const inner = lin(zone.foliage, 0.8);
  const tip = lin(zone.foliage, 2);
  const under = lin(zone.foliage, 0.45);
  const snow = lin(zone.snow);
  const shadeSnow = snow.clone().multiply(lin(0xc9dcf5));
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1);
    const r = THREE.MathUtils.lerp(2, 0.5, f);
    const y0 = 1.2 + f * 3.75;
    const apex = new THREE.Vector3(0, y0 + THREE.MathUtils.lerp(2, 1.15, f), 0);
    const ring: THREE.Vector3[] = [];
    for (let i = 0; i < points; i++) {
      const out = i % 2 === 0;
      const a = ((i + k * 0.7) / points) * Math.PI * 2;
      const jag = 0.86 + rnd(k * 31 + i) * 0.28;
      const rr = r * (out ? jag : 0.6);
      ring.push(new THREE.Vector3(Math.cos(a) * rr, y0 + (out ? -0.28 * jag : 0.24), Math.sin(a) * rr));
    }
    const snowTop = apex.clone().setY(apex.y + 0.07);
    for (let i = 0; i < points; i++) {
      const p0 = ring[i]!;
      const p1 = ring[(i + 1) % points]!;
      b.tri(apex, p1, p0, inner, tip, tip);
      if (detailed) b.tri(p0, p1, new THREE.Vector3(0, y0 + 0.35, 0), under);
      const s0 = snowTop.clone().lerp(p0, (i % 2 ? 0.94 : 0.74) + rnd(i + k * 9) * 0.05);
      const s1 = snowTop.clone().lerp(p1, (i % 2 ? 0.74 : 0.94) + rnd(((i + 1) % points) + k * 9) * 0.05);
      s0.y += 0.06;
      s1.y += 0.06;
      b.tri(snowTop, s1, s0, snow, shadeSnow, shadeSnow);
    }
  }
  return b.geometry();
}

/** Lumpy stone. Low and jumpable for the run (radius 1, 0.9 tall), or round for a falling boulder. */
export function rockGeometry(zone: Zone, boulder = false): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const pos = geo.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + wobble(v.x * 1.4, v.y * 1.4, v.z * 1.4) * (boulder ? 0.16 : 0.2) + wobble(v.x * 3.3 + 4, v.y * 3.3, v.z * 3.3) * 0.07);
    if (!boulder) v.y = v.y > 0 ? Math.min(0.86, v.y * 0.95) : v.y * 0.5;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const rock = lin(zone.rock, 1.05);
  const dark = lin(zone.rock, 0.6);
  const snow = lin(zone.snow);
  const c = new THREE.Color();
  return new Build()
    .add(
      smoothed(geo),
      (p, n) => {
        if (n.y > 2) return snow;
        return c.copy(dark).lerp(rock, THREE.MathUtils.clamp(0.5 + n.y * 0.6 + wobble(p.x * 4, p.y * 6, p.z * 4) * 0.4, 0, 1));
      },
      undefined,
      1,
    )
    .geometry();
}

/** Fallen trunk lying along X, one unit long and one tall. Scale X to the full length. */
export function logGeometry(): THREE.BufferGeometry {
  const b = new Build();
  const bark = lin(0x6b4630);
  const dark = lin(0x3c261b);
  const c = new THREE.Color();
  const body = new THREE.CylinderGeometry(0.47, 0.5, 1, 14, 10, true);
  const pos = body.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = 1 + Math.sin(a * 7 + pos.getY(i) * 5) * 0.035 + Math.sin(pos.getY(i) * 23 + Math.round(a * 3)) * 0.02;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  b.add(body, (p) => c.copy(dark).lerp(bark, 0.5 + 0.5 * Math.sin(p.y * 19 + p.z * 27)), at(0, 0.47, 0, 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) {
    b.add(new THREE.CircleGeometry(0.48, 14), 0xd9a86c, at(s * 0.5005, 0.47, 0, 0, (s * Math.PI) / 2, 0));
    b.add(new THREE.RingGeometry(0.2, 0.28, 14), 0xa9753f, at(s * 0.501, 0.47, 0, 0, (s * Math.PI) / 2, 0));
  }
  // A blanket of snow along the top, open underneath.
  b.add(new THREE.CylinderGeometry(0.52, 0.52, 0.985, 10, 1, true, -1.0, 2.0), 0xf7fbff, at(0, 0.47, 0, -Math.PI / 2, 0, Math.PI / 2));
  return b.geometry();
}

/** Rock needle, unit height, standing on y = 0. Scale Y is usually about five times X. */
export function spireGeometry(zone: Zone): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 22, 26).translate(0, 0.5, 0);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const middle = Math.hypot(pos.getX(i), pos.getZ(i)) < 1e-4;
    // Sharp arêtes with gullies between them, stepping in at every shelf on the way up to a broken point.
    const c = Math.cos(a);
    const s = Math.sin(a);
    const rib = 1 - Math.abs(wobble(c * 1.5 + 3, y * 1.6, s * 1.5));
    const chip = wobble(c * 3.4, y * 7, s * 3.4 + 5);
    const shelf = (y * 5 + wobble(c, 1, s) * 0.5 + 10) % 1;
    const r = (0.72 * Math.pow(1 - y * 0.97, 0.8) + 0.02) * (0.5 + 0.62 * rib + 0.12 * chip + 0.14 * (0.5 - shelf));
    pos.setXYZ(i, middle ? 0 : c * r + Math.sin(y * 3 + 1) * 0.07, y + (y > 0.05 && y < 0.99 ? chip * 0.012 : 0), middle ? 0 : s * r + Math.cos(y * 4) * 0.04);
  }
  const rock = lin(zone.rock, 1);
  return new Build().add(smoothed(geo), () => rock, undefined, 1).geometry();
}

/** Striped marker pole for the edge of the run. */
export function poleGeometry(): THREE.BufferGeometry {
  const b = new Build();
  for (let i = 0; i < 5; i++) {
    b.add(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 5, 1, true), i % 2 ? 0xffffff : 0xff4a1c, at(0, 0.21 + i * 0.42, 0));
  }
  b.add(new THREE.BoxGeometry(0.16, 0.3, 0.05), 0x22242c, at(0, 2.02, 0));
  return b.geometry();
}

export function cabinGeometry(): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const solid = new Build();
  const glow = new Build();
  const log = lin(0x7a4a2a);
  const dark = lin(0x4e2d1a);
  const c = new THREE.Color();
  solid.add(new THREE.BoxGeometry(7, 7.5, 6), (p) => c.copy(dark).lerp(log, 0.5 + 0.5 * Math.sin(p.y * 6)), at(0, 0.25, 0));
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) solid.add(new THREE.BoxGeometry(7.2, 0.2, 0.2), i % 2 ? log : dark, at(0, 0.4 + i * 0.48, s * 3.02));
  for (const s of [-1, 1]) {
    solid.add(new THREE.BoxGeometry(8.4, 0.24, 4.5), dark, at(0, 5.15, s * 1.75, s * 0.72, 0, 0));
    solid.add(new THREE.BoxGeometry(8.6, 0.5, 4.5), 0xf7fbff, at(0, 5.5, s * 1.78, s * 0.72, 0, 0));
  }
  solid.add(new THREE.CylinderGeometry(3.0, 3.0, 7, 3).rotateZ(Math.PI / 2), log, at(0, 4.5, 0, Math.PI / 6, 0, 0, [1, 0.85, 0.9]));
  solid.add(new THREE.BoxGeometry(0.9, 3, 0.9), 0x6a6468, at(2, 6.6, 0.8));
  solid.add(new THREE.BoxGeometry(1.1, 0.3, 1.1), 0xf7fbff, at(2, 8.2, 0.8));
  for (const s of [-1, 1]) {
    for (const x of [-1.9, 1.9]) glow.add(new THREE.BoxGeometry(1.2, 1.2, 0.1), 0xffb13d, at(x, 2.3, s * 3.12), 2.4);
    glow.add(new THREE.BoxGeometry(0.1, 1.2, 1.2), 0xffb13d, at(s * 3.55, 2.3, 0), 2.4);
    glow.add(new THREE.IcosahedronGeometry(0.22, 1), 0xffc866, at(s * 4, 3.9, 3.6), 4);
    glow.add(new THREE.IcosahedronGeometry(0.22, 1), 0xffc866, at(s * 4, 3.9, -3.6), 4);
  }
  return { solid: solid.geometry(), glow: glow.geometry() };
}

export function gondolaGeometry(): THREE.BufferGeometry {
  const b = new Build();
  b.add(new THREE.BoxGeometry(0.1, 2.4, 0.1), 0x3a3f4c, at(0, -1.2, 0));
  b.add(new THREE.BoxGeometry(2, 0.9, 2.6), 0xe3273a, at(0, -4, 0));
  b.add(new THREE.BoxGeometry(1.9, 0.95, 2.5), 0x27405f, at(0, -3.1, 0));
  b.add(new THREE.BoxGeometry(2.1, 0.25, 2.7), 0xf4f6fa, at(0, -2.5, 0));
  return b.geometry();
}
