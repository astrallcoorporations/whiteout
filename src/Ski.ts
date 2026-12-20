import * as THREE from 'three';
import { loadStowKitPack } from './loadStowKitPack';
import { outfitMaterial } from './SkierSkin';
import type { Outfit } from './models';

const LENGTH = 1.78; // metres, tip to tail
const TIP = -0.95; // how far in front of the boot the tip reaches
/** Turns the model so its tip points down -Z, the way skiers face. */
const FACING = Math.PI / 2; // the tall heel piece goes behind the boot
/** The generated ski is a plank. Real ones are half as wide and much thinner. */
const NARROW = 0.5;
const THIN = 0.62;

let template: Promise<THREE.Group> | null = null;

/** Decode the ski once, lay it along the snow and size it to the rider. */
function loadTemplate(): Promise<THREE.Group> {
  template ??= loadStowKitPack('default')
    .then((pack) => pack.loadMesh('ski'))
    .then((source) => {
      const holder = new THREE.Group();
      source.rotation.y = FACING;
      holder.add(source);
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(holder);
      const size = box.getSize(new THREE.Vector3());
      const mid = box.getCenter(new THREE.Vector3());
      const k = LENGTH / size.z;
      // The model is long along its own X, so width is its Z.
      source.position.set(-mid.x * k * NARROW, -box.min.y * k * THIN, TIP - box.min.z * k);
      source.scale.multiplyScalar(k);
      source.scale.y *= THIN;
      source.scale.z *= NARROW;
      return holder;
    });
  return template;
}

/** One ski in this racer's colours. */
export async function makeSki(outfit: Outfit | null): Promise<THREE.Group> {
  const ski = (await loadTemplate()).clone(true);
  ski.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const from = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const mat = outfitMaterial(from, outfit);
    mat.roughness = 0.3;
    mat.metalness = 0.1;
    mesh.material = mat;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  });
  return ski;
}
