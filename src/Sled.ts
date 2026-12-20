import * as THREE from 'three';
import { loadStowKitPack } from './loadStowKitPack';
import { outfitMaterial } from './SkierSkin';
import type { Outfit } from './models';

const LENGTH = 1.95;
const NARROW = 0.74; // the generated one is as wide as a door
const LOW = 0.78;
/** Turns the model so its runners sweep up toward -Z, the way skiers face. */
const FACING = -Math.PI / 2;

let template: Promise<THREE.Group> | null = null;

/** Decode the sledge once and size it to the rider. */
function loadTemplate(): Promise<THREE.Group> {
  template ??= loadStowKitPack('default')
    .then((pack) => pack.loadMesh('sled2'))
    .then((source) => {
      const holder = new THREE.Group();
      source.rotation.y = FACING;
      holder.add(source);
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(holder);
      const size = box.getSize(new THREE.Vector3());
      const mid = box.getCenter(new THREE.Vector3());
      const k = LENGTH / size.z;
      source.position.set(-mid.x * k * NARROW, -box.min.y * k * LOW, -mid.z * k);
      source.scale.multiplyScalar(k);
      source.scale.y *= LOW;
      source.scale.z *= NARROW;
      return holder;
    });
  return template;
}

/** A sledge in this racer's colours, or the original red for the player. */
export async function makeSled(outfit: Outfit | null): Promise<THREE.Group> {
  const sled = (await loadTemplate()).clone(true);
  sled.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const from = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const mat = outfitMaterial(from, outfit);
    mat.roughness = 0.38;
    mat.metalness = 0.12;
    mesh.material = mat;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  });
  return sled;
}
