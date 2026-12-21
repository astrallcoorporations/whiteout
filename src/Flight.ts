import * as THREE from 'three';
import { loadStowKitPack } from './loadStowKitPack';
import { outfitMaterial } from './SkierSkin';
import type { Outfit } from './models';

/** How a generated model is stood up and sized before it is worn. */
interface Fit {
  id: string;
  turn: [number, number, number];
  width: number; // metres across
}

const WINGS: Fit = { id: 'wings', turn: [0, -Math.PI / 2, 0], width: 2.7 };

/** Things to wear on your head, earned with stars. */
/**
 * `width`, `lift` and `back` were sized for the old stick body's round helmet, 0.30 m across. `crown` is metres below
 * the top of the real model's head bone, where the hat's rim sits so it comes down over the brow like it did there.
 */
export const HATS: { name: string; stars: number; fit: Fit | null; lift: number; back: number; crown: number }[] = [
  { name: 'Helmet', stars: 0, fit: null, lift: 0, back: 0, crown: 0 },
  { name: 'Bobble hat', stars: 1, fit: { id: 'bobble', turn: [0, Math.PI, 0], width: 0.37 }, lift: -0.03, back: 0.01, crown: 0.13 },
  { name: 'Viking', stars: 4, fit: { id: 'viking', turn: [0, Math.PI, 0], width: 0.53 }, lift: -0.1, back: 0.012, crown: 0.185 },
];

/** The real model's head is about 0.24 m across, so a hat sized for the 0.30 m stick helmet is shrunk by this on it. */
export const HAT_ON_MODEL = 0.78;

const templates = new Map<string, Promise<THREE.Group>>();

/** Decode a model once, centre it, stand it on its base and make it `width` metres across. */
function fitted({ id, turn, width }: Fit): Promise<THREE.Group> {
  let made = templates.get(id);
  if (!made) {
    made = loadStowKitPack('default')
      .then((pack) => pack.loadMesh(id))
      .then((source) => {
        const holder = new THREE.Group();
        source.rotation.set(...turn);
        holder.add(source);
        holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(holder);
        const mid = box.getCenter(new THREE.Vector3());
        const k = width / box.getSize(new THREE.Vector3()).x;
        source.position.set(-mid.x * k, -box.min.y * k, -mid.z * k);
        source.scale.multiplyScalar(k);
        return holder;
      });
    templates.set(id, made);
  }
  return made;
}

async function wearable(fit: Fit, outfit: Outfit | null): Promise<THREE.Group> {
  const g = (await fitted(fit)).clone(true);
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const from = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const mat = outfitMaterial(from, outfit);
    mat.roughness = 0.42;
    mat.metalness = 0.08;
    mesh.material = mat;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
  });
  return g;
}

/** The jet wings, in the rider's colours. */
export const makeWings = (outfit: Outfit): Promise<THREE.Group> => wearable(WINGS, { ...outfit, pattern: 0 });
export const makeHat = (index: number): Promise<THREE.Group> | null => {
  const fit = HATS[index]?.fit;
  return fit ? wearable(fit, null) : null;
};

const CELLS = 11;
const SPAN = 5.6;
const CHORD = 2.1;
const ARC = 1.15; // radians the canopy curves through
const HIGH = 4.1; // metres from shoulders to canopy

/** A ram-air canopy: puffed cells in two colours, a dark open mouth at the front, and lines down to the shoulders. */
export function makeChute(o: Outfit): THREE.Group {
  const g = new THREE.Group();
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const colours = [new THREE.Color(o.jacket), new THREE.Color(o.trim)];
  const radius = SPAN / ARC;
  const across = 6;
  const along = 7;
  const put = (cell: number, i: number, j: number, under: boolean) => {
    const u = (cell + i / across) / CELLS - 0.5;
    const v = j / along;
    // Each cell balloons between its seams, and the section is thickest a quarter of the way back.
    const puff = Math.sin((i / across) * Math.PI) * 0.16;
    const thick = 0.34 * Math.sqrt(Math.max(0, v)) * (1 - v) * 2.2;
    const r = radius + (under ? -puff * 0.25 : thick + puff);
    const a = u * ARC;
    pos.push(Math.sin(a) * r, HIGH + Math.cos(a) * r - radius + (v - 0.4) * -0.34, (v - 0.45) * CHORD * (1 - 0.28 * Math.pow(Math.abs(u) * 2, 2.4)));
    const c = colours[cell % 3 === 1 ? 1 : 0]!;
    const k = under ? 0.62 : 1;
    col.push(c.r * k, c.g * k, c.b * k);
    return pos.length / 3 - 1;
  };
  for (const under of [false, true]) {
    for (let cell = 0; cell < CELLS; cell++) {
      const at: number[][] = [];
      for (let i = 0; i <= across; i++) at.push(Array.from({ length: along + 1 }, (_, j) => put(cell, i, j, under)));
      for (let i = 0; i < across; i++) {
        for (let j = 0; j < along; j++) {
          const [a, b, c, d] = [at[i]![j]!, at[i + 1]![j]!, at[i]![j + 1]!, at[i + 1]![j + 1]!];
          if (under) idx.push(a, b, c, b, d, c);
          else idx.push(a, c, b, b, c, d);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
  cloth.castShadow = true;
  const lines: number[] = [];
  for (let cell = 0; cell <= CELLS; cell++) {
    const a = (cell / CELLS - 0.5) * ARC;
    for (const z of [-0.35, 0.1, 0.5]) {
      lines.push(Math.sin(a) * radius, HIGH + Math.cos(a) * radius - radius, z * CHORD * 0.8);
      lines.push(Math.sign(a || 1) * 0.2, 0.05, 0.02);
    }
  }
  const rope = new THREE.BufferGeometry();
  rope.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  g.add(cloth, new THREE.LineSegments(rope, new THREE.LineBasicMaterial({ color: 0x1c2030, transparent: true, opacity: 0.6 })));
  g.traverse((x) => (x.frustumCulled = false));
  return g;
}

/** Throw away what `makeChute` made. */
export function dropChute(g: THREE.Group) {
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    (mesh.material as THREE.Material | undefined)?.dispose();
  });
}
