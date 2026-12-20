import * as THREE from 'three';
import { Build, at } from './world/build';

/** Metres past the finish line. */
export const STAGE = 44;

const STEP = 2;
/** Where each place stands, from the middle of the podium. The fourth is left on the snow. */
export const SPOTS = [
  { x: 0, y: 1.25, z: 0 },
  { x: STEP, y: 0.85, z: 0 },
  { x: -STEP, y: 0.5, z: 0 },
  { x: STEP * 1.68, y: 0, z: 0.5 },
];

const METAL = [0xffc933, 0xc9d5e6, 0xd98a4c];

export function buildPodium(): THREE.Group {
  const b = new Build();
  SPOTS.slice(0, 3).forEach((s, i) => {
    // Sunk well into the slope, so it stands level on any hill.
    b.add(new THREE.BoxGeometry(STEP - 0.06, s.y + 4, 1.9), 0x15408f, at(s.x, (s.y - 4) / 2, s.z));
    b.add(new THREE.BoxGeometry(STEP - 0.02, 0.12, 2), 0xf4f8ff, at(s.x, s.y - 0.06, s.z));
    b.add(new THREE.BoxGeometry(STEP - 0.3, 0.2, 0.06), METAL[i]!, at(s.x, s.y - 0.32, s.z - 0.97));
    for (let k = 0; k <= i; k++) b.add(new THREE.BoxGeometry(0.09, 0.26, 0.06), METAL[i]!, at(s.x + (k - i / 2) * 0.2, s.y - 0.62, s.z - 0.97));
  });
  const mesh = new THREE.Mesh(b.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 }));
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
