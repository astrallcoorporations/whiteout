import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A reindeer built in code: one skinned mesh for the coat and one for the harness, on a skeleton of plain bones.
 * Faces -Z, stands on y = 0. About a metre at the shoulder.
 *
 * The animation is all procedural. On the snow it walks, trots or gallops by speed, with the hooves planted for the
 * stance and folded for the swing. Off the ground it tucks its legs up under itself and stretches its neck out. It
 * leans and looks into the turns, and takes a landing on the front legs first, then the hind.
 */

const COAT_BACK = new THREE.Color(0x56412f);
const COAT_SIDE = new THREE.Color(0x7c624b);
const COAT_BELLY = new THREE.Color(0xc9b597);
const MANE = new THREE.Color(0xeee3cf);
const RUMP = new THREE.Color(0xf1e8d8);
const LEG = new THREE.Color(0x3f3024);
const SOCK = new THREE.Color(0xe3d8c4);
const HOOF = new THREE.Color(0x1b1715);
const MUZZLE = new THREE.Color(0x40332a);
const NOSE = new THREE.Color(0x231c18);
const EYE = new THREE.Color(0x0a0807);
const ANTLER_BASE = new THREE.Color(0x5e4630);
const ANTLER_TIP = new THREE.Color(0xe2d2ae);
const LEATHER = new THREE.Color(0x9e1428);
const GOLD = new THREE.Color(0xe2b24a);

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const wrap = (x: number) => x - Math.floor(x);

/** Bones, in the order of the skeleton. */
const B = {
  root: 0,
  body: 1,
  neck: 2,
  head: 3,
  earL: 4,
  earR: 5,
  tail: 6,
  fUpL: 7,
  fLoL: 8,
  fFtL: 9,
  fUpR: 10,
  fLoR: 11,
  fFtR: 12,
  hUpL: 13,
  hLoL: 14,
  hFtL: 15,
  hUpR: 16,
  hLoR: 17,
  hFtR: 18,
} as const;

const BODY_Y = 0.86;
const SHOULDER = v3(0.115, 0.85 - BODY_Y, -0.4);
const HIP = v3(0.12, 0.86 - BODY_Y, 0.4);
const NECK_AT = v3(0, 1.0 - BODY_Y, -0.5);
const HEAD_AT = v3(0, 0.3, -0.26); // from the neck
const F_UP = 0.4;
const F_LO = 0.3;
const H_UP = 0.4;
const H_LO = 0.33;
const HIND_REST = 0.32; // the gaskin runs back from the stifle, the cannon comes straight back down

/** Where each bone sits in its parent, before any animation. */
function restOffsets(): { parent: number; at: THREE.Vector3 }[] {
  const o: { parent: number; at: THREE.Vector3 }[] = [];
  o[B.root] = { parent: -1, at: v3(0, 0, 0) };
  o[B.body] = { parent: B.root, at: v3(0, BODY_Y, 0) };
  o[B.neck] = { parent: B.body, at: NECK_AT.clone() };
  o[B.head] = { parent: B.neck, at: HEAD_AT.clone() };
  o[B.earL] = { parent: B.head, at: v3(-0.065, 0.075, 0.05) };
  o[B.earR] = { parent: B.head, at: v3(0.065, 0.075, 0.05) };
  o[B.tail] = { parent: B.body, at: v3(0, 1.0 - BODY_Y, 0.6) };
  for (const [up, lo, ft, s] of [
    [B.fUpL, B.fLoL, B.fFtL, -1],
    [B.fUpR, B.fLoR, B.fFtR, 1],
  ] as const) {
    o[up] = { parent: B.body, at: v3(s * SHOULDER.x, SHOULDER.y, SHOULDER.z) };
    o[lo] = { parent: up, at: v3(0, -F_UP, 0) };
    o[ft] = { parent: lo, at: v3(0, -F_LO, 0) };
  }
  for (const [up, lo, ft, s] of [
    [B.hUpL, B.hLoL, B.hFtL, -1],
    [B.hUpR, B.hLoR, B.hFtR, 1],
  ] as const) {
    o[up] = { parent: B.body, at: v3(s * HIP.x, HIP.y, HIP.z) };
    o[lo] = { parent: up, at: v3(0, -H_UP, 0) };
    o[ft] = { parent: lo, at: v3(0, -H_LO, 0) };
  }
  return o;
}

// --- Shapes ----------------------------------------------------------------------------------------------------------

type Paint = (p: THREE.Vector3, out: THREE.Color) => void;

/** Give a part one bone and a colour per vertex. Positions are in the bone's own space; `at` moves them into the deer's. */
function part(
  g: THREE.BufferGeometry,
  bone: number,
  at: THREE.Vector3,
  paint: Paint | THREE.Color,
): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  g.dispose();
  for (const name of Object.keys(geo.attributes))
    if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
  const pos = geo.attributes['position']!;
  const n = pos.count;
  const colors = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    if (paint instanceof THREE.Color) c.copy(paint);
    else paint(p, c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.translate(at.x, at.y, at.z);
  const idx = new Uint16Array(n * 4);
  const wts = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    idx[i * 4] = bone;
    wts[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(wts, 4));
  return geo;
}

/**
 * A rounded body of revolution along -Z: `profile(u)` gives the top, bottom and half width at u (0 front, 1 back).
 * The ends close with a blunt, superellipse cap.
 */
function blob(
  front: number,
  back: number,
  profile: (u: number) => [number, number, number],
  seg = 26,
  rings = 18,
  blunt = 2.6,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, rings);
  g.rotateX(Math.PI / 2); // poles to -Z and +Z
  const pos = g.attributes['position']!;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const zs = THREE.MathUtils.clamp(p.z, -1, 1);
    const ring = Math.hypot(p.x, p.y);
    const dx = ring > 1e-6 ? p.x / ring : 0;
    const dy = ring > 1e-6 ? p.y / ring : 0;
    const f = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(zs), blunt)), 1 / blunt);
    const u = (zs + 1) / 2;
    const [top, bottom, half] = profile(u);
    const mid = (top + bottom) / 2;
    const h = (top - bottom) / 2;
    pos.setXYZ(i, dx * f * half, mid + dy * f * h, front + u * (back - front));
  }
  g.computeVertexNormals();
  return g;
}

/** A tube through `pts`, its radius running through `radii` along the length. Squashed sideways by `flat`. */
function tube(
  pts: THREE.Vector3[],
  radii: number[],
  radial = 8,
  segs = 0,
  flat = 1,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const tubular = segs || Math.max(4, pts.length * 4);
  const g = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const pos = g.attributes['position']!;
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular;
    curve.getPointAt(u, c);
    const k = u * (radii.length - 1);
    const a = Math.floor(Math.min(k, radii.length - 2));
    const r = THREE.MathUtils.lerp(radii[a]!, radii[a + 1]!, k - a);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      p.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r);
      p.x *= flat;
      pos.setXYZ(idx, c.x + p.x, c.y + p.y, c.z + p.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function ellipsoid(
  rx: number,
  ry: number,
  rz: number,
  at: THREE.Vector3,
  seg = 12,
  rings = 9,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, rings);
  g.scale(rx, ry, rz);
  g.translate(at.x, at.y, at.z);
  return g;
}

/** A ring around an elliptical section: harness straps. */
function strap(
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  thick: number,
  width: number,
  tilt = 0,
): THREE.BufferGeometry {
  // The torus lies in XY, round the Z axis: across the body. Its tube is scaled with it, so size it to come out `thick`.
  const tube = thick / Math.min(rx, ry);
  const g = new THREE.TorusGeometry(1, tube, 4, 28);
  g.scale(rx, ry, width / (2 * tube));
  g.rotateX(tilt);
  g.translate(cx, cy, cz);
  return g;
}

// --- The deer --------------------------------------------------------------------------------------------------------

/** Body profile, in body-bone space (y = 0 at the shoulder joint's height). */
function torsoProfile(u: number): [number, number, number] {
  // Withers hump at the front, a dip behind it, the croup rounding off over the hips.
  const top =
    1.1 -
    BODY_Y +
    0.05 * Math.exp(-((u - 0.2) ** 2) / 0.012) -
    0.06 * smooth(clamp01((u - 0.3) / 0.35)) +
    0.03 * Math.exp(-((u - 0.83) ** 2) / 0.01);
  // Deep chest, the belly rising towards the flank.
  const bottom = 0.6 - BODY_Y + 0.02 * Math.cos(u * 6) + 0.12 * smooth(clamp01((u - 0.45) / 0.45));
  const half =
    0.2 +
    0.025 * Math.exp(-((u - 0.4) ** 2) / 0.03) -
    0.03 * Math.exp(-((u - 0.66) ** 2) / 0.01) +
    0.01 * Math.exp(-((u - 0.86) ** 2) / 0.01);
  return [top, bottom, half];
}

function coatPaint(p: THREE.Vector3, c: THREE.Color) {
  // Dark along the spine, lighter down the sides, pale under the belly. Cream ruff at the chest, white round the tail.
  const y = p.y + BODY_Y;
  const down = clamp01((1.08 - y) / 0.45);
  c.copy(COAT_BACK).lerp(COAT_SIDE, smooth(clamp01(down * 1.6)));
  c.lerp(COAT_BELLY, smooth(clamp01((down - 0.72) / 0.28)));
  const chest = clamp01((-p.z - 0.38) / 0.18) * clamp01((1.02 - y) / 0.2);
  c.lerp(MANE, smooth(chest) * 0.85);
  const rump =
    clamp01((p.z - 0.45) / 0.12) * clamp01(1 - Math.abs(p.x) / 0.16) * clamp01((y - 0.74) / 0.1);
  c.lerp(RUMP, smooth(rump));
}

function buildCoat(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const at0 = v3(0, 0, 0);
  const off = restOffsets();
  /** Where a bone sits in deer space at rest (all rotations zero). */
  const world = (b: number): THREE.Vector3 => {
    const p = v3(0, 0, 0);
    for (let k = b; k >= 0; k = off[k]!.parent) p.add(off[k]!.at);
    return p;
  };

  // Body.
  parts.push(part(blob(-0.64, 0.62, torsoProfile, 30, 20), B.body, world(B.body), coatPaint));
  // Shoulders and haunches bulge out of the body over the legs.
  for (const s of [-1, 1]) {
    parts.push(
      part(
        ellipsoid(0.06, 0.15, 0.13, v3(s * 0.135, -0.04, -0.38)),
        B.body,
        world(B.body),
        coatPaint,
      ),
    );
    parts.push(
      part(ellipsoid(0.06, 0.17, 0.17, v3(s * 0.13, -0.01, 0.4)), B.body, world(B.body), coatPaint),
    );
  }

  // Neck: thick at the shoulders, narrowing to the throat. The long pale mane hangs under it.
  const neckPaint: Paint = (p, c) => {
    const under = clamp01((-p.y * 0.4 + (p.z + 0.1) * -0.5 + 0.08) / 0.12);
    c.copy(COAT_SIDE).lerp(MANE, smooth(clamp01(0.35 + (0.06 - p.y * 0.5 - p.z * 0.6) * 2.2)));
    c.lerp(COAT_BACK, smooth(clamp01((p.y - 0.08 + p.z * 0.4) / 0.12)) * 0.6);
    void under;
  };
  parts.push(
    part(
      tube(
        [v3(0, -0.06, 0.1), v3(0, 0.08, -0.06), v3(0, 0.2, -0.17), v3(0, 0.31, -0.26)],
        [0.16, 0.13, 0.1, 0.082],
        12,
        14,
        0.74,
      ),
      B.neck,
      world(B.neck),
      neckPaint,
    ),
  );
  parts.push(part(ellipsoid(0.07, 0.12, 0.1, v3(0, 0.02, -0.12)), B.neck, world(B.neck), MANE));
  parts.push(part(ellipsoid(0.045, 0.08, 0.055, v3(0, -0.05, -0.17)), B.neck, world(B.neck), MANE));

  // Head: a broad brow tapering to a long soft muzzle, dark at the tip.
  const headPaint: Paint = (p, c) => {
    c.copy(COAT_SIDE).lerp(COAT_BACK, clamp01((p.y - 0.02) / 0.08) * 0.7);
    c.lerp(MUZZLE, smooth(clamp01((-p.z - 0.2) / 0.1)));
    c.lerp(NOSE, smooth(clamp01((-p.z - 0.31) / 0.05)));
    c.lerp(COAT_BELLY, clamp01((-0.05 - p.y) / 0.04) * 0.5);
  };
  const headShape = (u: number): [number, number, number] => {
    // u = 0 at the nose, 1 behind the jaw.
    const brow = smooth(clamp01((u - 0.35) / 0.4));
    return [
      0.035 + 0.06 * brow + 0.01 * Math.sin(u * 3),
      -0.045 - 0.05 * brow,
      0.048 + 0.042 * brow,
    ];
  };
  const head = blob(-0.36, 0.06, headShape, 20, 14, 2.2);
  head.rotateX(-0.12);
  parts.push(part(head, B.head, world(B.head), headPaint));
  for (const s of [-1, 1]) {
    parts.push(
      part(
        ellipsoid(0.016, 0.016, 0.013, v3(s * 0.078, 0.035, -0.08), 8, 6),
        B.head,
        world(B.head),
        EYE,
      ),
    );
    // Ears: long leaves standing out to the side.
    const ear = ellipsoid(0.028, 0.072, 0.014, v3(0, 0.06, 0), 10, 8);
    ear.rotateZ(-s * 1.05);
    ear.rotateX(0.3);
    parts.push(
      part(ear, s < 0 ? B.earL : B.earR, world(s < 0 ? B.earL : B.earR), (p, c) =>
        c.copy(COAT_SIDE).lerp(MANE, clamp01(0.3 - p.z * 20)),
      ),
    );
    // Antlers: a long beam sweeping up, back and out, then forward at the top, with a shovel of a brow tine over the face.
    // Sized down from life so they read as antlers from the chase camera without towering over the run.
    const A = (x: number, y: number, z: number) =>
      v3(s * (0.04 + (x - 0.04) * 0.78), 0.085 + (y - 0.085) * 0.72, 0.03 + (z - 0.03) * 0.78);
    const base = v3(s * 0.04, 0.085, 0.03);
    const beam = [
      base,
      A(0.13, 0.27, 0.11),
      A(0.25, 0.47, 0.07),
      A(0.31, 0.66, -0.06),
      A(0.27, 0.8, -0.21),
    ];
    const antlerPaint: Paint = (p, c) =>
      c.copy(ANTLER_BASE).lerp(ANTLER_TIP, smooth(clamp01((p.y - 0.1) / 0.42)));
    parts.push(
      part(
        tube(beam, [0.026, 0.022, 0.018, 0.015, 0.008], 6, 22),
        B.head,
        world(B.head),
        antlerPaint,
      ),
    );
    const tines: [THREE.Vector3[], number][] = [
      [[A(0.06, 0.13, 0.04), A(0.06, 0.17, -0.05), A(0.045, 0.15, -0.12)], 0.012], // brow
      [[A(0.12, 0.25, 0.1), A(0.15, 0.33, -0.02), A(0.15, 0.36, -0.12)], 0.011], // bez
      [[A(0.25, 0.47, 0.07), A(0.3, 0.55, 0.16), A(0.33, 0.6, 0.2)], 0.01], // back
      [[A(0.31, 0.66, -0.06), A(0.38, 0.75, -0.06), A(0.41, 0.82, -0.09)], 0.009],
      [[A(0.29, 0.75, -0.15), A(0.24, 0.85, -0.14), A(0.22, 0.92, -0.16)], 0.008],
      [[A(0.27, 0.8, -0.21), A(0.31, 0.86, -0.3), A(0.32, 0.9, -0.36)], 0.007],
    ];
    for (const [pts, r] of tines)
      parts.push(part(tube(pts, [r, r * 0.7, r * 0.25], 5, 8), B.head, world(B.head), antlerPaint));
  }

  // Tail: a short pale flag.
  const tail = ellipsoid(0.055, 0.03, 0.1, v3(0, -0.02, 0.05));
  tail.rotateX(0.5);
  parts.push(
    part(tail, B.tail, world(B.tail), (p, c) =>
      c.copy(COAT_SIDE).lerp(RUMP, clamp01(0.5 - p.y * 18)),
    ),
  );

  // Legs: muscle up top, a thin dark cannon, a pale sock and a big splayed hoof.
  const legPaint =
    (top: number): Paint =>
    (p, c) => {
      c.copy(COAT_SIDE).lerp(LEG, smooth(clamp01((top - p.y) / 0.25)));
    };
  const hoof = (): THREE.BufferGeometry[] => {
    const parts: THREE.BufferGeometry[] = [];
    // The pastern runs forward a touch to a wide cloven hoof, with dew claws behind.
    parts.push(
      tube([v3(0, 0, 0), v3(0, -0.05, -0.012), v3(0, -0.085, -0.03)], [0.03, 0.034, 0.04], 8, 6),
    );
    for (const s of [-1, 1]) {
      const toe = ellipsoid(0.032, 0.03, 0.06, v3(s * 0.026, -0.112, -0.045), 10, 7);
      parts.push(toe);
      parts.push(ellipsoid(0.012, 0.016, 0.02, v3(s * 0.03, -0.06, 0.035), 6, 5));
    }
    return parts;
  };
  const hoofPaint: Paint = (p, c) =>
    c.copy(SOCK).lerp(HOOF, smooth(clamp01((-0.075 - p.y) / 0.025)));
  for (const s of [-1, 1] as const) {
    const [up, lo, ft] = s < 0 ? [B.fUpL, B.fLoL, B.fFtL] : [B.fUpR, B.fLoR, B.fFtR];
    parts.push(
      part(
        tube(
          [v3(0, 0.12, 0.01), v3(0, -0.05, 0.02), v3(0, -0.25, 0.0), v3(0, -F_UP, 0)],
          [0.085, 0.072, 0.045, 0.036],
          9,
          12,
          0.78,
        ),
        up,
        world(up),
        legPaint(-0.18),
      ),
    );
    parts.push(part(ellipsoid(0.034, 0.045, 0.036, v3(0, 0, 0.004)), lo, world(lo), LEG));
    parts.push(
      part(
        tube(
          [v3(0, 0, 0), v3(0, -F_LO * 0.5, 0.004), v3(0, -F_LO, 0)],
          [0.031, 0.026, 0.028],
          7,
          6,
        ),
        lo,
        world(lo),
        LEG,
      ),
    );
    for (const g of hoof()) parts.push(part(g, ft, world(ft), hoofPaint));
  }
  for (const s of [-1, 1] as const) {
    const [up, lo, ft] = s < 0 ? [B.hUpL, B.hLoL, B.hFtL] : [B.hUpR, B.hLoR, B.hFtR];
    parts.push(
      part(
        tube(
          [v3(0, 0.15, -0.02), v3(0, -0.06, 0.0), v3(0, -0.27, 0.02), v3(0, -H_UP, 0)],
          [0.1, 0.085, 0.05, 0.036],
          9,
          12,
          0.72,
        ),
        up,
        world(up),
        legPaint(-0.2),
      ),
    );
    // The point of the hock.
    parts.push(part(ellipsoid(0.03, 0.05, 0.045, v3(0, 0.0, 0.02)), lo, world(lo), LEG));
    parts.push(
      part(
        tube(
          [v3(0, 0, 0), v3(0, -H_LO * 0.5, -0.004), v3(0, -H_LO, 0)],
          [0.032, 0.027, 0.028],
          7,
          6,
        ),
        lo,
        world(lo),
        LEG,
      ),
    );
    for (const g of hoof()) parts.push(part(g, ft, world(ft), hoofPaint));
  }
  void at0;
  const geo = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  return geo;
}

/** Red leather and gold: a breast collar of bells, a girth strap, a bridle, and rings for the traces. */
function buildTack(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const off = restOffsets();
  const world = (b: number): THREE.Vector3 => {
    const p = v3(0, 0, 0);
    for (let k = b; k >= 0; k = off[k]!.parent) p.add(off[k]!.at);
    return p;
  };
  const body = world(B.body);
  // Girth: round the ribs just behind the front legs, with a padded red saddle on top.
  const [gt, gb, gh] = torsoProfile(0.3);
  parts.push(
    part(
      strap(0, (gt + gb) / 2, -0.26, gh + 0.008, (gt - gb) / 2 + 0.008, 0.01, 0.04),
      B.body,
      body,
      LEATHER,
    ),
  );
  parts.push(part(ellipsoid(0.13, 0.022, 0.1, v3(0, gt - 0.004, -0.25)), B.body, body, LEATHER));
  parts.push(part(ellipsoid(0.03, 0.02, 0.03, v3(0, gt + 0.018, -0.25), 8, 6), B.body, body, GOLD));
  // Breast collar: across the front of the chest from shoulder to shoulder, hung with bells.
  const collar = [
    v3(-0.2, 0.0, -0.2),
    v3(-0.17, -0.06, -0.48),
    v3(0, -0.1, -0.62),
    v3(0.17, -0.06, -0.48),
    v3(0.2, 0.0, -0.2),
  ];
  parts.push(part(tube(collar, [0.018, 0.02, 0.022, 0.02, 0.018], 5, 20), B.body, body, LEATHER));
  const path = new THREE.CatmullRomCurve3(collar, false, 'centripetal');
  for (let k = 1; k <= 7; k++) {
    const at = path.getPointAt(k / 8);
    parts.push(
      part(ellipsoid(0.026, 0.026, 0.026, at.add(v3(0, -0.03, -0.012)), 8, 6), B.body, body, GOLD),
    );
  }
  // Trace rings on the girth, where the lines back to the sleigh hook on.
  for (const s of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.03, 0.008, 4, 10);
    ring.rotateY(Math.PI / 2);
    ring.translate(s * (gh + 0.02), -0.04, -0.2);
    parts.push(part(ring, B.body, body, GOLD));
  }
  // Bridle: a noseband and a strap over the poll.
  const head = world(B.head);
  parts.push(part(strap(0, -0.01, -0.22, 0.07, 0.06, 0.008, 0.018, -0.15), B.head, head, LEATHER));
  parts.push(part(strap(0, 0.02, 0.0, 0.095, 0.1, 0.008, 0.018, 0.25), B.head, head, LEATHER));
  for (const s of [-1, 1])
    parts.push(
      part(ellipsoid(0.014, 0.014, 0.014, v3(s * 0.06, -0.04, -0.27), 6, 5), B.head, head, GOLD),
    );
  // A collar of bells round the neck too.
  const neck = world(B.neck);
  parts.push(part(strap(0, 0.06, -0.06, 0.1, 0.13, 0.012, 0.035, -0.7), B.neck, neck, LEATHER));
  for (const a of [-1.1, -0.55, 0, 0.55, 1.1])
    parts.push(
      part(
        ellipsoid(
          0.022,
          0.022,
          0.022,
          v3(Math.sin(a) * 0.1, -0.03 - Math.cos(a) * 0.05, -0.12 - Math.cos(a) * 0.05),
          8,
          6,
        ),
        B.neck,
        neck,
        GOLD,
      ),
    );
  const geo = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  return geo;
}

let shared: {
  coat: THREE.BufferGeometry;
  tack: THREE.BufferGeometry;
  fur: THREE.Material;
  leather: THREE.Material;
} | null = null;
function assets() {
  shared ??= {
    coat: buildCoat(),
    tack: buildTack(),
    fur: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
    leather: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.35,
    }),
  };
  return shared;
}

// --- Gaits -----------------------------------------------------------------------------------------------------------

/** Where in the cycle each foot lands (left hind, right hind, left fore, right fore), and how long it stays down. */
interface Gait {
  feet: [number, number, number, number];
  duty: number;
  reach: number; // how far each leg swings, in radians either side
  fold: number; // how hard the knee folds in the swing
  bounce: number;
  rock: number;
  beats: number; // body bobs per cycle
}
const WALK: Gait = {
  feet: [0, 0.5, 0.25, 0.75],
  duty: 0.64,
  reach: 0.3,
  fold: 0.75,
  bounce: 0.014,
  rock: 0.015,
  beats: 2,
};
const TROT: Gait = {
  feet: [0, 0.5, 0.5, 0],
  duty: 0.45,
  reach: 0.38,
  fold: 1.15,
  bounce: 0.03,
  rock: 0.02,
  beats: 2,
};
const GALLOP: Gait = {
  feet: [0, 0.1, 0.44, 0.54],
  duty: 0.3,
  reach: 0.55,
  fold: 1.55,
  bounce: 0.075,
  rock: 0.075,
  beats: 1,
};

interface LegPose {
  up: number;
  lo: number;
  ft: number;
}
const LEGS = [
  { up: B.hUpL, lo: B.hLoL, ft: B.hFtL, front: false, side: -1 },
  { up: B.hUpR, lo: B.hLoR, ft: B.hFtR, front: false, side: 1 },
  { up: B.fUpL, lo: B.fLoL, ft: B.fFtL, front: true, side: -1 },
  { up: B.fUpR, lo: B.fLoR, ft: B.fFtR, front: true, side: 1 },
] as const;

/** One leg at phase `p` of a gait: planted and sweeping back, or folded and swinging through. */
function stepLeg(g: Gait, front: boolean, p: number, out: LegPose): boolean {
  const reach = g.reach * (front ? 1.1 : 0.95);
  let swing: number;
  let fold = 0;
  let planted = false;
  if (p < g.duty) {
    // Planted: the hoof stays put while the body passes over it.
    swing = reach * (1 - (2 * p) / g.duty);
    planted = true;
  } else {
    const u = (p - g.duty) / (1 - g.duty);
    // Snatched up and back, folded tight, then flicked out ahead to land.
    swing = -reach + 2 * reach * smooth(u) + (front ? 0.22 * Math.sin(Math.PI * u) * u : 0);
    fold = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 1.2);
  }
  if (front) {
    out.up = swing + fold * 0.45 * g.fold;
    out.lo = -fold * 1.15 * g.fold;
    out.ft = -fold * 0.55 * g.fold + (planted ? 0.12 * Math.sin((Math.PI * p) / g.duty) : 0);
  } else {
    out.up = swing - HIND_REST - fold * 0.45 * g.fold;
    out.lo = HIND_REST + fold * 1.05 * g.fold;
    out.ft = -fold * 0.4 * g.fold - (planted ? 0.1 * Math.sin((Math.PI * p) / g.duty) : 0);
  }
  return planted;
}

/** Legs folded up under the body for flight. */
const TUCK: LegPose[] = [
  { up: -1.05, lo: 2.15, ft: -0.55 },
  { up: -0.95, lo: 2.05, ft: -0.5 },
  { up: 1.3, lo: -2.25, ft: -0.6 },
  { up: 1.22, lo: -2.15, ft: -0.55 },
];

const lerpLeg = (a: LegPose, b: LegPose, t: number, out: LegPose) => {
  out.up = a.up + (b.up - a.up) * t;
  out.lo = a.lo + (b.lo - a.lo) * t;
  out.ft = a.ft + (b.ft - a.ft) * t;
};

export interface Footfall {
  /** Which leg: 0 left hind, 1 right hind, 2 left fore, 3 right fore. */
  leg: number;
  /** The hoof's world position as it landed. */
  at: THREE.Vector3;
}

export class Reindeer {
  readonly root = new THREE.Group();
  private bones: THREE.Bone[] = [];
  private rest: THREE.Vector3[] = [];
  private phase = 0;
  private tuck = 0;
  private airTime = 0;
  private settle = 0;
  private settleV = 0;
  private settleBack = 0;
  private settleBackV = 0;
  private speed = 0;
  private lean = 0;
  private time = Math.random() * 100;
  private planted = [true, true, true, true];
  private legs: LegPose[] = LEGS.map(() => ({ up: 0, lo: 0, ft: 0 }));
  private tmp: LegPose[] = LEGS.map(() => ({ up: 0, lo: 0, ft: 0 }));
  private tmp2: LegPose[] = LEGS.map(() => ({ up: 0, lo: 0, ft: 0 }));
  /** Hooves that came down since the last frame. */
  readonly steps: Footfall[] = [];
  /** Counts whole strides, so the bells can ring in time. */
  strides = 0;

  constructor(
    private readonly seed: number,
    size = 1,
  ) {
    const { coat, tack, fur, leather } = assets();
    const off = restOffsets();
    for (let i = 0; i < off.length; i++) {
      const b = new THREE.Bone();
      b.position.copy(off[i]!.at);
      this.rest.push(off[i]!.at.clone());
      this.bones.push(b);
      if (off[i]!.parent >= 0) this.bones[off[i]!.parent]!.add(b);
    }
    this.root.add(this.bones[0]!);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    for (const [geo, mat] of [
      [coat, fur],
      [tack, leather],
    ] as const) {
      const mesh = new THREE.SkinnedMesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.bind(skeleton);
      this.root.add(mesh);
    }
    this.root.scale.setScalar(size);
    this.phase = wrap(seed * 0.37);
  }

  private bone(i: number) {
    return this.bones[i]!;
  }

  /** The bit at the corner of the mouth, in world space, for the reins. */
  bit(side: number, out: THREE.Vector3): THREE.Vector3 {
    return this.bone(B.head).localToWorld(out.set(side * 0.062, -0.04, -0.27));
  }

  /** The trace ring on the girth, in world space. */
  ring(side: number, out: THREE.Vector3): THREE.Vector3 {
    return this.bone(B.body).localToWorld(out.set(side * 0.235, -0.04, -0.2));
  }

  /**
   * `speed` in m/s, `air` 1 off the ground, `lean` -1..1 into the turn, `dip` the landing squash from the rider (0 or
   * below). Fills `steps` with the hooves that came down.
   */
  animate(dt: number, speed: number, air: number, lean: number, dip: number) {
    this.steps.length = 0;
    if (dt <= 0) return;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const t = this.time;
    this.speed += (speed - this.speed) * (1 - Math.exp(-4 * dt));
    this.lean += (lean - this.lean) * (1 - Math.exp(-7 * dt));
    const sp = this.speed;

    // Off the ground long enough that it is not just a bump: fold the legs up. Back down: land, front then back.
    const flying = air > 0.5;
    if (flying) this.airTime += dt;
    const wantTuck = flying && this.airTime > 0.1 ? 1 : 0;
    if (!flying && this.airTime > 0.25) {
      const hit = Math.min(1, this.airTime / 1.1);
      this.settleV -= 3.2 * hit;
      this.settleBackV -= 2.6 * hit;
    }
    if (!flying) this.airTime = 0;
    this.tuck += (wantTuck - this.tuck) * (1 - Math.exp(-(wantTuck ? 9 : 11) * dt));
    // The landing is a spring: the front legs take it, the hind a moment later.
    this.settleV += (-170 * this.settle - 15 * this.settleV + dip * 30) * dt;
    this.settle += this.settleV * dt;
    this.settleBackV += (-120 * this.settleBack - 12 * this.settleBackV) * dt;
    this.settleBack += this.settleBackV * dt;
    const squash = Math.min(0, this.settle);
    const squashBack = Math.min(0, this.settleBack);

    // Gait by speed: walk, trot, then the gallop the sleigh runs at.
    const moving = clamp01(sp / 0.6);
    const toTrot = smooth(clamp01((sp - 1.6) / 1.4));
    const toGallop = smooth(clamp01((sp - 4.5) / 2.5));
    const hz =
      toGallop > 0
        ? THREE.MathUtils.lerp(2.2, Math.min(3.4, 1.9 + sp * 0.045), toGallop)
        : toTrot > 0
          ? THREE.MathUtils.lerp(1.2, 2.2, toTrot)
          : 0.55 + sp * 0.5;
    const before = this.phase;
    if (!flying) this.phase = wrap(this.phase + hz * dt * moving);
    else this.phase = wrap(this.phase + 0.6 * dt);
    if (this.phase < before && !flying) this.strides++;
    const ph = this.phase;
    const g1 = toGallop > 0 ? TROT : WALK;
    const g2 = toGallop > 0 ? GALLOP : TROT;
    const mixG = toGallop > 0 ? toGallop : toTrot;

    const ground = 1 - this.tuck;
    for (let i = 0; i < 4; i++) {
      const front = LEGS[i]!.front;
      const a = stepLeg(g1, front, wrap(ph - g1.feet[i]!), this.tmp[i]!);
      const b = stepLeg(g2, front, wrap(ph - g2.feet[i]!), this.tmp2[i]!);
      lerpLeg(this.tmp[i]!, this.tmp2[i]!, mixG, this.legs[i]!);
      // Standing still: legs square under the body.
      const leg = this.legs[i]!;
      leg.up *= moving;
      leg.lo = leg.lo * moving + (front ? 0 : HIND_REST) * (1 - moving);
      leg.ft *= moving;
      if (!front) leg.up += -HIND_REST * (1 - moving);
      // In the air the legs fold tight, paddling a little.
      const paddle = Math.sin(t * 5 + i * 1.7) * 0.08;
      const tuck = TUCK[i]!;
      this.tmp[i]!.up = tuck.up + paddle;
      this.tmp[i]!.lo = tuck.lo - paddle * 0.6;
      this.tmp[i]!.ft = tuck.ft;
      lerpLeg(leg, this.tmp[i]!, this.tuck, leg);
      // Landing: the knees give.
      const give = front ? -squash : -squashBack;
      if (front) {
        leg.up += give * 0.35;
        leg.lo -= give * 0.9;
        leg.ft += give * 0.5;
      } else {
        leg.up -= give * 0.4;
        leg.lo += give * 0.85;
        leg.ft -= give * 0.4;
      }
      // Outside legs reach out a little wider into a turn.
      const outward = -this.lean * LEGS[i]!.side;
      this.bone(LEGS[i]!.up).rotation.set(
        leg.up,
        0,
        outward * 0.08 * ground - LEGS[i]!.side * 0.03,
      );
      this.bone(LEGS[i]!.lo).rotation.set(leg.lo, 0, 0);
      this.bone(LEGS[i]!.ft).rotation.set(leg.ft, 0, 0);
      const down = (mixG < 0.5 ? a : b) && moving > 0.5 && !flying;
      if (down && !this.planted[i]) this.steps.push({ leg: i, at: new THREE.Vector3() });
      this.planted[i] = down;
    }

    // Body: the bound of the gallop, nose up as the hinds drive and down as the fronts land, and the lean of the turn.
    const g = mixG > 0.5 ? g2 : g1;
    const bob =
      (Math.cos(Math.PI * 2 * g.beats * (ph - 0.3)) * 0.5 + 0.5) *
      THREE.MathUtils.lerp(g1.bounce, g2.bounce, mixG) *
      moving;
    const rock =
      Math.sin(Math.PI * 2 * (ph - 0.15)) * THREE.MathUtils.lerp(g1.rock, g2.rock, mixG) * moving;
    const breathe = Math.sin(t * 1.9 + this.seed) * 0.004;
    const body = this.bone(B.body);
    body.position.set(
      0,
      BODY_Y + (bob + breathe) * ground + this.tuck * 0.06 + squash * 0.1 + squashBack * 0.04,
      0,
    );
    body.rotation.set(
      rock * ground + this.tuck * 0.04 + squash * 0.12 - squashBack * 0.08,
      -this.lean * 0.05,
      -this.lean * 0.16,
    );

    // Neck and head: steady against the rock, stretched out in flight, looking into the turn. At rest, a look about.
    const idle = 1 - moving;
    const lookX =
      (Math.sin(t * 0.37 + this.seed * 3) + Math.sin(t * 0.91 + this.seed)) * 0.18 * idle;
    const graze = Math.max(0, Math.sin(t * 0.21 + this.seed * 5)) ** 6 * idle;
    const nod = Math.sin(Math.PI * 2 * (ph - 0.05)) * 0.08 * moving * ground;
    const neck = this.bone(B.neck);
    neck.rotation.set(
      -rock * 0.9 * ground + nod - this.tuck * 0.55 - graze * 0.9 + squash * 0.2,
      -this.lean * 0.22 + lookX,
      this.lean * 0.05,
    );
    const head = this.bone(B.head);
    head.rotation.set(
      -0.42 + nod * 0.6 + this.tuck * 0.35 - squash * 0.25 - graze * 0.4,
      -this.lean * 0.18 + lookX * 0.6,
      0,
    );
    // Ears go back with speed and lie flat in the air. Now and then one flicks.
    const back = Math.max(clamp01(sp / 18), this.tuck);
    for (const [i, s] of [
      [B.earL, -1],
      [B.earR, 1],
    ] as const) {
      const flick = Math.max(0, Math.sin(t * 0.8 + this.seed * 7 + s * 1.3)) ** 24 * 0.5;
      this.bone(i).rotation.set(back * 0.9 + flick, 0, -s * (0.1 + back * 0.15) - s * flick);
    }
    const tail = this.bone(B.tail);
    tail.rotation.set(
      -0.3 -
        this.tuck * 0.6 +
        Math.sin(Math.PI * 2 * ph) * 0.15 * moving +
        Math.max(0, Math.sin(t * 1.3 + this.seed)) ** 16 * 0.6 * idle,
      0,
      0,
    );

    if (this.steps.length) {
      this.root.updateMatrixWorld(true);
      for (const s of this.steps)
        this.bone(LEGS[s.leg]!.ft).localToWorld(s.at.set(0, -0.12, -0.04));
    }
  }
}
