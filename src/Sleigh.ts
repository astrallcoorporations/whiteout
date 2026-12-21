import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import sleighUrl from './assets/santa-sleigh.glb?url';

/**
 * The reindeer sleigh: Santa's sleigh is a modelled mesh (src/assets/santa-sleigh.glb), the reindeer are built from plain shapes.
 * Faces -Z like the riders. The seat sits at the same height as the sledge's, so the sitting pose fits both.
 *
 * `body` is the sleigh itself. `team` is the two reindeer and their harness, hung off the front of the
 * sleigh so it can swing into the turns ahead of it.
 */
export interface Sleigh {
  body: THREE.Group;
  team: THREE.Group;
  /** Run the reindeer: `speed` in m/s, `air` 0..1. */
  animate(dt: number, speed: number, air: number): void;
}

const RED = 0xb3122e;
const GOLD = 0xd9a63a;
const VELVET = 0x1d5c3a;
const DARK = 0x2a1a12;
const COAT = 0x7a5232;
const CREAM = 0xe6d6b8;
const ANTLER = 0xcdb48a;

const HITCH = -1.02; // where the harness meets the front of the sleigh
const TEAM_Z = -1.75; // reindeer bodies, from the hitch
const TEAM_X = 0.42;
const UPPER = 0.42;
const LOWER = 0.44;

/** The modelled sleigh, fitted to the ride: about 2 m long, runners on the snow, the seat where the rider sits. */
const MODEL_SCALE = 1.2;
const MODEL_LIFT = 0.353 * MODEL_SCALE; // the model's runners sit 0.353 below its middle
const MODEL_SHIFT = -0.25; // back towards the rider so the backrest is behind the hips
/** How much higher the rider sits in the modelled sleigh than on the sledge's cushion. */
export const SLEIGH_SEAT_LIFT = 0.22;

let loaded: Promise<THREE.Object3D> | null = null;

/** Load the sleigh model once and share it between every sleigh in the scene. */
function loadModel(): Promise<THREE.Object3D> {
  loaded ??= new GLTFLoader().loadAsync(sleighUrl).then((gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // The model comes with its colours baked into an unlit glow. Light it like the rest of the mountain instead.
      const old = mesh.material as THREE.MeshStandardMaterial;
      const map = old.emissiveMap ?? old.map;
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      mesh.material = new THREE.MeshStandardMaterial({ map, roughness: 0.7, metalness: 0.05 });
      old.dispose();
    });
    model.scale.setScalar(MODEL_SCALE);
    model.position.set(0, MODEL_LIFT, MODEL_SHIFT);
    return model;
  });
  return loaded;
}

const mat = (color: number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** One mesh per material out of many small parts, so the whole thing is a handful of draw calls. */
function merged(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const geo = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  for (const g of parts) g.dispose();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** A rod from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, radial = 6): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, radial, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  g.translate(x, y, z);
  return g;
}

function ball(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function buildBody(): THREE.Group {
  const body = new THREE.Group();
  const red: THREE.BufferGeometry[] = [];
  const gold: THREE.BufferGeometry[] = [];
  const velvet: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];

  // Side panels: a high back, a dip for climbing in, and a front that sweeps up into a curl.
  const profile = new THREE.Shape();
  // Drawn with x = -z, so it reads front to back once it is turned to run along the sleigh.
  profile.moveTo(-0.82, 0.15);
  profile.lineTo(-0.82, 0.86);
  profile.quadraticCurveTo(-0.6, 0.62, -0.25, 0.54);
  profile.lineTo(0.45, 0.52);
  profile.quadraticCurveTo(0.9, 0.56, 1.0, 0.78);
  profile.quadraticCurveTo(1.08, 0.66, 0.98, 0.56);
  profile.quadraticCurveTo(0.86, 0.3, 0.7, 0.15);
  profile.lineTo(-0.82, 0.15);
  for (const side of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(profile, { depth: 0.05, bevelEnabled: false, curveSegments: 10 });
    g.rotateY(Math.PI / 2);
    g.translate(side > 0 ? 0.4 : -0.45, 0, 0);
    red.push(g);
    // Gold piping along the top edge.
    const edge = new THREE.CatmullRomCurve3([v(0, 0.86, 0.82), v(0, 0.64, 0.55), v(0, 0.54, 0.1), v(0, 0.53, -0.45), v(0, 0.6, -0.85), v(0, 0.78, -1.0)]);
    const pipe = new THREE.TubeGeometry(edge, 24, 0.022, 5, false);
    pipe.translate(side * 0.448, 0, 0);
    gold.push(pipe);
  }
  red.push(box(0.84, 0.05, 1.56, 0, 0.17, -0.02)); // floor
  red.push(box(0.84, 0.72, 0.05, 0, 0.5, 0.8)); // back
  red.push(box(0.84, 0.36, 0.05, 0, 0.36, -0.76, -0.35)); // dash
  gold.push(box(0.9, 0.04, 0.06, 0, 0.87, 0.8)); // top rail of the back
  velvet.push(box(0.78, 0.12, 0.52, 0, 0.24, 0.42)); // seat, top at the sledge's cushion height
  velvet.push(box(0.78, 0.44, 0.1, 0, 0.52, 0.72, -0.12)); // backrest

  // Runners: long and low, curling up and back over the front.
  for (const side of [-1, 1]) {
    const x = side * 0.42;
    const curve = new THREE.CatmullRomCurve3([v(x, 0.05, 0.98), v(x, 0.035, 0.2), v(x, 0.04, -0.62), v(x, 0.16, -1.06), v(x, 0.44, -1.2), v(x, 0.62, -1.02), v(x, 0.55, -0.9)]);
    gold.push(new THREE.TubeGeometry(curve, 40, 0.032, 6, false));
    for (const z of [0.62, 0.05, -0.5]) dark.push(rod(v(x, 0.05, z), v(x, 0.16, z), 0.02));
  }
  body.add(merged(red, mat(RED, 0.45, 0.05)), merged(gold, mat(GOLD, 0.32, 0.75)), merged(velvet, mat(VELVET, 0.9)), merged(dark, mat(DARK, 0.7)));
  return body;
}

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  /** Where in the stride this leg is. */
  offset: number;
  front: boolean;
}

interface Deer {
  root: THREE.Group;
  torso: THREE.Group;
  legs: Leg[];
}

function buildDeer(coatMat: THREE.Material, creamMat: THREE.Material, antlerMat: THREE.Material, hoofMat: THREE.Material, beat: number): Deer {
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);
  const coat: THREE.BufferGeometry[] = [];
  const cream: THREE.BufferGeometry[] = [];
  const antler: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CapsuleGeometry(0.2, 0.55, 4, 10);
  trunk.rotateX(Math.PI / 2);
  trunk.scale(0.85, 1, 1);
  trunk.translate(0, 0.95, 0);
  coat.push(trunk);
  coat.push(rod(v(0, 1.02, -0.32), v(0, 1.42, -0.52), 0.095, 8)); // neck
  const head = new THREE.CapsuleGeometry(0.085, 0.2, 4, 8);
  head.rotateX(Math.PI / 2 - 0.5);
  head.translate(0, 1.47, -0.66);
  coat.push(head);
  for (const s of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.035, 0.12, 5);
    ear.rotateZ(-s * 1.1);
    ear.translate(s * 0.1, 1.56, -0.58);
    coat.push(ear);
    // Antlers: a beam up and back, with a couple of tines.
    const beam = new THREE.CatmullRomCurve3([v(s * 0.04, 1.56, -0.6), v(s * 0.12, 1.72, -0.58), v(s * 0.2, 1.86, -0.5), v(s * 0.26, 1.98, -0.4)]);
    antler.push(new THREE.TubeGeometry(beam, 10, 0.018, 5, false));
    antler.push(rod(v(s * 0.12, 1.72, -0.58), v(s * 0.15, 1.84, -0.7), 0.013, 4));
    antler.push(rod(v(s * 0.2, 1.86, -0.5), v(s * 0.3, 1.94, -0.6), 0.012, 4));
    dark.push(ball(0.018, s * 0.065, 1.53, -0.72)); // eyes
  }
  dark.push(ball(0.035, 0, 1.39, -0.83)); // nose
  cream.push(ball(0.15, 0, 1.0, -0.3, 0.9, 1.05, 0.8)); // ruff at the chest
  cream.push(ball(0.06, 0, 1.06, 0.46)); // tail
  torso.add(merged(coat, coatMat), merged(cream, creamMat), merged(antler, antlerMat), merged(dark, hoofMat));

  // Each leg is a hip and a knee, so a stride can fold.
  const legs: Leg[] = [];
  const upperGeo = new THREE.CylinderGeometry(0.055, 0.04, UPPER, 6);
  upperGeo.translate(0, -UPPER / 2, 0);
  const lowerGeo = new THREE.CylinderGeometry(0.035, 0.03, LOWER, 6);
  lowerGeo.translate(0, -LOWER / 2, 0);
  const hoofGeo = new THREE.CylinderGeometry(0.04, 0.048, 0.06, 6);
  hoofGeo.translate(0, -LOWER - 0.02, 0);
  // A gallop: the hind pair lands, then the front pair, each foot a beat after its partner.
  const spots: [number, number, boolean, number][] = [
    [-0.12, -0.3, true, 0],
    [0.12, -0.3, true, 0.5],
    [-0.12, 0.3, false, Math.PI],
    [0.12, 0.3, false, Math.PI + 0.5],
  ];
  for (const [x, z, front, offset] of spots) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.92, z);
    const upper = new THREE.Mesh(upperGeo, coatMat);
    const knee = new THREE.Group();
    knee.position.y = -UPPER;
    const lower = new THREE.Mesh(lowerGeo, coatMat);
    const hoof = new THREE.Mesh(hoofGeo, hoofMat);
    for (const m of [upper, lower, hoof]) {
      m.castShadow = true;
      m.frustumCulled = false;
    }
    knee.add(lower, hoof);
    hip.add(upper, knee);
    torso.add(hip);
    legs.push({ hip, knee, offset: offset + beat, front });
  }
  return { root, torso, legs };
}

export function makeSleigh(): Sleigh {
  const body = new THREE.Group();
  // The model faces -Z like the riders. If it fails to load, the old plain-shape sleigh stands in.
  loadModel().then(
    (model) => body.add(model.clone()),
    (err) => {
      console.warn('Sleigh model failed to load, using the plain one', err);
      body.add(...buildBody().children);
    },
  );
  const team = new THREE.Group();
  team.position.set(0, 0, HITCH);
  const coatMat = mat(COAT, 0.85);
  const creamMat = mat(CREAM, 0.9);
  const antlerMat = mat(ANTLER, 0.7);
  const hoofMat = mat(DARK, 0.6);
  const deer = [-1, 1].map((side, i) => {
    const d = buildDeer(coatMat, creamMat, antlerMat, hoofMat, i * 0.9);
    d.root.position.set(side * TEAM_X, 0, TEAM_Z);
    team.add(d.root);
    return d;
  });

  // Traces from each collar back to the dash, a yoke across the chests, and bells on everything.
  const leather: THREE.BufferGeometry[] = [];
  const bells: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * TEAM_X;
    const from = v(x, 1.0, TEAM_Z + 0.36);
    const to = v(side * 0.36, 0.42, 0.02);
    leather.push(rod(from, to, 0.016, 4));
    for (let k = 1; k <= 4; k++) {
      const at = from.clone().lerp(to, k / 5);
      bells.push(ball(0.032, at.x, at.y - 0.03, at.z));
    }
    // Collar with its own ring of bells.
    const collar = new THREE.TorusGeometry(0.13, 0.025, 5, 12);
    collar.rotateX(Math.PI / 2 - 0.45);
    collar.translate(x, 1.12, TEAM_Z - 0.38);
    leather.push(collar);
    for (const a of [-0.9, 0, 0.9]) bells.push(ball(0.03, x + Math.sin(a) * 0.13, 1.02, TEAM_Z - 0.38 - Math.cos(a) * 0.06));
  }
  leather.push(rod(v(-TEAM_X, 1.0, TEAM_Z - 0.3), v(TEAM_X, 1.0, TEAM_Z - 0.3), 0.022, 5));
  team.add(merged(leather, mat(DARK, 0.65)), merged(bells, mat(GOLD, 0.25, 0.85)));

  let stride = 0;
  let flight = 0;
  return {
    body,
    team,
    animate(dt, speed, air) {
      stride += dt * Math.min(15, 4 + speed * 0.2);
      flight += (air - flight) * (1 - Math.exp(-6 * dt));
      for (const d of deer) {
        const s = stride + d.legs[0]!.offset;
        const ground = 1 - flight;
        d.torso.position.y = Math.abs(Math.sin(s)) * 0.06 * ground + flight * 0.08;
        d.torso.rotation.x = Math.sin(s) * 0.06 * ground - flight * 0.12;
        for (const leg of d.legs) {
          const p = stride + leg.offset;
          const swing = Math.sin(p) * (leg.front ? 0.5 : 0.45);
          // Off the ground the reindeer stretch out and run on air.
          const leap = leg.front ? 1.0 : -0.9;
          leg.hip.rotation.x = swing * ground + (leap + Math.sin(p * 0.5) * 0.15) * flight;
          // The knee folds as the foot comes forward, clear of the snow.
          const fold = Math.max(0, Math.cos(p)) * (leg.front ? -0.85 : 0.7);
          leg.knee.rotation.x = fold * ground + (leg.front ? -0.5 : 0.4) * flight;
        }
      }
    },
  };
}
