import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Outfit } from './models';

/**
 * A racing toboggan, built in code: chrome runners that curl up over the nose, a lacquered slat deck, a padded seat,
 * grab rails and a front bar for the heels. The nose points down -Z like the rider. The snow is at y = 0 and the
 * cushion's top sits at the rider's seat height.
 */

const RUNNER_X = 0.29;
const DECK_Y = 0.19;
const DECK_FRONT = -0.58;
const DECK_BACK = 0.84;
const SLATS = 5;
const SLAT_W = 0.088;
const SLAT_GAP = 0.018;
/** The player's own sledge keeps the classic red. Rivals ride in their colours. */
const CLASSIC = { jacket: 0xc4161c, trim: 0xf3efe6 };

type Parts = ReturnType<typeof makeParts>;
// Shared by every sledge: the shapes, and the materials that never change colour.
let parts: Parts | null = null;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const tube = (points: THREE.Vector3[], radius: number, segments = 64) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), segments, radius, 10, false);

/** One runner: a flat blade on the snow that sweeps up into a J over the nose. */
function runnerLine(x: number): THREE.Vector3[] {
  return [
    v(x, 0.07, 0.9),
    v(x, 0.03, 0.78),
    v(x, 0.02, 0.4),
    v(x, 0.02, -0.2),
    v(x, 0.026, -0.55),
    v(x, 0.07, -0.76),
    v(x, 0.17, -0.9),
    v(x, 0.3, -0.96),
    v(x * 0.98, 0.41, -0.92),
    v(x * 0.96, 0.43, -0.82),
    v(x * 0.95, 0.38, -0.74),
  ];
}

/** A grab rail along each side, high in the middle where the hands haul on it. */
function railLine(x: number): THREE.Vector3[] {
  return [v(x * 0.97, DECK_Y + 0.02, DECK_BACK - 0.02), v(x, 0.34, 0.66), v(x * 1.02, 0.4, 0.2), v(x * 1.02, 0.39, -0.18), v(x, 0.3, -0.46), v(x * 0.95, DECK_Y + 0.03, DECK_FRONT + 0.02)];
}

function makeParts() {
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe9edf2, metalness: 1, roughness: 0.16, envMapIntensity: 1.25 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.7, roughness: 0.42 });
  const wood = new THREE.MeshPhysicalMaterial({ color: 0xc58a4e, roughness: 0.5, clearcoat: 0.85, clearcoatRoughness: 0.18 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.92 });
  const cushion = new THREE.MeshStandardMaterial({ color: 0x23262f, roughness: 0.85 });
  const rope = new THREE.MeshStandardMaterial({ color: 0xd9cba6, roughness: 0.95 });

  // The cowl over the nose, drawn side-on (forward, up) and pushed out across the width.
  const outline = new THREE.Shape();
  outline.moveTo(0.54, DECK_Y + 0.005);
  outline.quadraticCurveTo(0.79, DECK_Y + 0.005, 0.9, 0.36);
  outline.lineTo(0.885, 0.385);
  outline.quadraticCurveTo(0.76, DECK_Y + 0.03, 0.54, DECK_Y + 0.03);
  outline.closePath();
  const width = 0.5;
  const cowl = new THREE.ExtrudeGeometry(outline, { depth: width, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 3, curveSegments: 18 });
  // Shape x is forward (-Z), the push goes across (X).
  cowl.rotateY(Math.PI / 2);
  cowl.translate(-width / 2, 0, 0);

  return {
    chrome,
    steel,
    wood,
    rubber,
    cushion,
    rope,
    runner: [tube(runnerLine(-RUNNER_X), 0.019, 80), tube(runnerLine(RUNNER_X), 0.019, 80)],
    rail: [tube(railLine(-RUNNER_X - 0.02), 0.015), tube(railLine(RUNNER_X + 0.02), 0.015)],
    bumper: tube([v(-RUNNER_X, 0.07, 0.9), v(-0.16, 0.12, 0.95), v(0.16, 0.12, 0.95), v(RUNNER_X, 0.07, 0.9)], 0.016, 32),
    // A tow rope slung between the runner curls, draped over the cowl.
    ropeLine: tube([v(-RUNNER_X * 0.95, 0.4, -0.8), v(-0.16, 0.33, -0.7), v(0, 0.305, -0.665), v(0.16, 0.33, -0.7), v(RUNNER_X * 0.95, 0.4, -0.8)], 0.011, 40),
    slat: new RoundedBoxGeometry(SLAT_W, 0.022, DECK_BACK - DECK_FRONT, 2, 0.008),
    cross: new THREE.BoxGeometry(RUNNER_X * 2 + 0.03, 0.022, 0.05),
    post: new THREE.CylinderGeometry(0.011, 0.013, 1, 8),
    bar: new THREE.CylinderGeometry(0.017, 0.017, RUNNER_X * 2 + 0.02, 14),
    grip: new THREE.CylinderGeometry(0.024, 0.024, 0.22, 12),
    pad: new RoundedBoxGeometry(0.11, 0.05, 0.05, 2, 0.015),
    seat: new RoundedBoxGeometry(0.46, 0.075, 0.5, 3, 0.03),
    back: new RoundedBoxGeometry(0.44, 0.19, 0.06, 3, 0.025),
    cowl,
    plate: new RoundedBoxGeometry(0.16, 0.1, 0.012, 2, 0.006),
  };
}

function lacquer(color: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
}

/** Lets Skier.wear() repaint a rival's sledge when their outfit changes. */
function follow(mat: THREE.MeshStandardMaterial, which: 'jacket' | 'trim') {
  mat.userData['wear'] = {
    jacket: which === 'jacket' ? mat.color : new THREE.Color(),
    trim: which === 'trim' ? mat.color : new THREE.Color(),
    pattern: { value: 0 },
  };
}

/** A sledge in this racer's colours, or the classic red for the player. */
export async function makeSled(outfit: Outfit | null): Promise<THREE.Group> {
  parts ??= makeParts();
  const P = parts;
  const colours = outfit ?? CLASSIC;
  const paint = lacquer(colours.jacket);
  const accent = lacquer(colours.trim);
  if (outfit) {
    follow(paint, 'jacket');
    follow(accent, 'trim');
  }

  const sled = new THREE.Group();
  sled.name = 'sledge';
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    sled.add(mesh);
    return mesh;
  };

  for (const g of P.runner) add(g, P.chrome);
  add(P.bumper, P.chrome);

  // Knees: short struts from the runners up to the frame, leaning in to the narrower deck.
  for (const z of [0.66, 0.22, -0.2, -0.5]) {
    for (const s of [-1, 1]) {
      const post = add(P.post, P.steel, s * (RUNNER_X - 0.02), 0.03 + (DECK_Y - 0.04) / 2, z);
      post.scale.y = DECK_Y - 0.035;
      post.rotation.z = s * 0.2;
    }
  }
  for (const z of [0.66, 0.02, -0.5]) add(P.cross, P.steel, 0, DECK_Y - 0.022, z);

  // The deck: wooden slats, the middle one painted as a racing stripe.
  const mid = (DECK_BACK + DECK_FRONT) / 2;
  for (let i = 0; i < SLATS; i++) {
    const x = (i - (SLATS - 1) / 2) * (SLAT_W + SLAT_GAP);
    add(P.slat, i === (SLATS - 1) / 2 ? accent : P.wood, x, DECK_Y, mid);
  }

  add(P.cowl, paint);
  // A number plate on the nose, in the accent colour.
  const plate = add(P.plate, accent, 0, 0.279, -0.792);
  plate.rotation.x = -0.95;

  for (const g of P.rail) add(g, paint);
  // Rubber where the hands go.
  for (const s of [-1, 1]) {
    const grip = add(P.grip, P.rubber, s * (RUNNER_X + 0.022), 0.398, 0.01);
    grip.rotation.x = Math.PI / 2;
  }

  // The front bar the heels brace on, with a pad each side.
  const bar = add(P.bar, P.chrome, 0, 0.255, DECK_FRONT + 0.02);
  bar.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) add(P.pad, P.rubber, s * 0.15, 0.255, DECK_FRONT + 0.05);

  // Padded seat and a low backrest.
  add(P.seat, P.cushion, 0, DECK_Y + 0.05, 0.43);
  const back = add(P.back, P.cushion, 0, 0.33, 0.74);
  back.rotation.x = 0.38;

  add(P.ropeLine, P.rope);
  return sled;
}
