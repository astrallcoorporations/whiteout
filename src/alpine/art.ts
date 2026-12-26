import * as THREE from 'three';
import type { StowKitPack } from '@series-inc/stowkit-three-loader';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadStowKitPack } from '../loadStowKitPack';
import type { FirArt } from './forest';
import { rockStandIn, setTiling, snowStandIn } from './textures';

export interface Art {
  fir: FirArt;
  rocks: THREE.BufferGeometry[];
  rocksFar: THREE.BufferGeometry[];
  rockNormal: THREE.Texture;
  snow: THREE.Texture;
  stone: THREE.Texture;
  puff: THREE.Texture;
  cloud: THREE.Texture;
  grain: THREE.Texture;
  props: THREE.Texture;
  /** What stands beside a race, and the people watching it. */
  kit: THREE.Texture;
  crowd: THREE.Texture;
  prop: Record<string, THREE.BufferGeometry>;
  /** What could not be loaded, for the log. */
  missing: string[];
}

const PROPS = ['cabin', 'cabin_glow', 'cabin_far', 'lift_tower', 'gondola', 'banner', 'gate', 'arch', 'balloon', 'groomer', 'ski_rack', 'snowman', 'trail_sign', 'feather_flags', 'race_gate_red', 'race_gate_blue', 'marker_pole', 'felled_log', 'start_hut', 'ice_hut', 'grandstand'];
const LETTERS = ['a', 'b', 'c', 'd'];

/** One plain geometry out of whatever the pack hands back, in metres, standing on y = 0. */
function flatten(group: THREE.Object3D): THREE.BufferGeometry {
  group.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const count = g.getAttribute('position').count;
    // Every part needs the same set of attributes, as plain floats.
    const out = new THREE.BufferGeometry();
    const take = (name: string, size: number, fill: number) => {
      const from = g.getAttribute(name);
      const data = new Float32Array(count * size).fill(fill);
      if (from) for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) data[i * size + k] = from.getComponent(i, k);
      out.setAttribute(name, new THREE.BufferAttribute(data, size));
    };
    take('position', 3, 0);
    take('normal', 3, 0);
    take('uv', 2, 0);
    take('color', 3, 1);
    out.setIndex(g.index ? Array.from(g.index.array) : [...Array(count).keys()]);
    parts.push(out);
  });
  return parts.length === 1 ? parts[0]! : mergeGeometries(parts)!;
}

/** Everything modelled for the mountain. Pieces that fail to arrive are left out, never faked as something else. */
export function loadArt(progress: (share: number) => void): Promise<Art> {
  // The races wear the same art, so whoever asks second gets what the first one fetched.
  if (!shared) shared = fetchArt(progress);
  else void shared.then(() => progress(1));
  return shared;
}

let shared: Promise<Art> | null = null;

async function fetchArt(progress: (share: number) => void): Promise<Art> {
  const missing: string[] = [];
  const pack: StowKitPack | null = await loadStowKitPack('alpine').catch(() => null);
  let done = 0;
  const step = () => progress(++done / 50);
  const texture = async (name: string, color: boolean, tiled = false): Promise<THREE.Texture | null> => {
    const tex = pack ? await pack.loadTexture(name).catch(() => null) : null;
    step();
    if (!tex) {
      missing.push(name);
      return null;
    }
    if (tiled) setTiling(tex);
    else {
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 2;
    }
    tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tex;
  };
  const mesh = async (name: string): Promise<THREE.BufferGeometry> => {
    const g = pack ? await pack.loadMesh(name).then(flatten).catch(() => null) : null;
    step();
    if (g) return g;
    missing.push(name);
    const none = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) none.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), n));
    none.setIndex([0, 1, 2]);
    return none;
  };
  const clear = () => {
    const t = new THREE.DataTexture(new Uint8Array([140, 140, 140, 0]), 1, 1);
    t.needsUpdate = true;
    return t;
  };
  const [firColor, firNormal, boughColor, boughNormal, rockNormal, snow, stone, puff, cloud, grain, props, kit, crowd] = await Promise.all([
    texture('alpine_fir_color', true),
    texture('alpine_fir_normal', false),
    texture('alpine_bough_color', true),
    texture('alpine_bough_normal', false),
    texture('alpine_rock_normal', false),
    texture('alpine_snow', false, true),
    texture('alpine_rockface', false, true),
    texture('alpine_puff', false),
    texture('alpine_cloud', false),
    texture('alpine_grain', false),
    texture('alpine_props_color', true),
    texture('alpine_kit_color', true),
    texture('alpine_crowd', true),
  ]);
  const near = await Promise.all(LETTERS.map((l) => mesh(`fir_${l}`)));
  const mid = await Promise.all(LETTERS.map((l) => mesh(`fir_${l}_mid`)));
  const boulders = await Promise.all(['a', 'b', 'c'].map((l) => mesh(`boulder_${l}`)));
  const rocks = [...(await Promise.all(LETTERS.map((l) => mesh(`rock_${l}`)))), ...boulders];
  const rocksFar = [...(await Promise.all(LETTERS.map((l) => mesh(`rock_${l}_lod`)))), ...boulders];
  const prop: Record<string, THREE.BufferGeometry> = {};
  await Promise.all(PROPS.map(async (n) => (prop[n] = await mesh(n))));
  if (missing.length) console.warn('Mountain art missing:', missing.join(', '));
  return {
    fir: { color: firColor ?? clear(), normal: firNormal ?? clear(), boughColor: boughColor ?? clear(), boughNormal: boughNormal ?? clear(), near, mid },
    rocks,
    rocksFar,
    rockNormal: rockNormal ?? clear(),
    snow: snow ?? snowStandIn(),
    stone: stone ?? rockStandIn(),
    puff: puff ?? clear(),
    cloud: cloud ?? clear(),
    grain: grain ?? clear(),
    props: props ?? clear(),
    kit: kit ?? clear(),
    crowd: crowd ?? clear(),
    prop,
    missing,
  };
}
