import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIR_TALL } from '../alpine/scatter';
import { loadArt } from '../alpine/art';
import { makeKit, type Kit } from './kit';

/** The open mountain's own trees, stone and huts, cut to the size the races are built at. */
export interface RaceArt {
  /** Three grown firs: whole near you, simpler further on, and a picture of the same tree beyond that. */
  firs: { near: THREE.BufferGeometry; mid: THREE.BufferGeometry; far: THREE.BufferGeometry }[];
  bough: THREE.Material;
  card: THREE.Material;
  /** Loose stone, a metre in radius and 0.9 tall. */
  stones: THREE.BufferGeometry[];
  crag: THREE.Texture;
  powder: THREE.Texture;
  /** Painted wood, steel and cloth. */
  wall: THREE.MeshStandardMaterial;
  lamp: THREE.MeshBasicMaterial;
  cabin: THREE.BufferGeometry;
  cabinLamps: THREE.BufferGeometry;
  chalet: THREE.BufferGeometry;
  chaletLamps: THREE.BufferGeometry;
  gondola: THREE.BufferGeometry;
  tower: THREE.BufferGeometry;
  arch: THREE.BufferGeometry;
  fence: THREE.BufferGeometry;
  banner: THREE.BufferGeometry;
  kit: Kit;
}

/** The big firs stand 15 m tall on the mountain. Here the runs are narrower, so they are cut to about ten. */
const FIR = 0.62;
/** Where the lift tower's cables sit on the model, and how high. */
export const TOWER_ARM = 2.6;
export const TOWER_TOP = 12;

let ready: RaceArt | null = null;
let asked: Promise<RaceArt> | null = null;

/** What has arrived so far, for builders that cannot wait. */
export const raceArt = (): RaceArt | null => ready;

export function loadRaceArt(): Promise<RaceArt> {
  asked ??= make().then((a) => (ready = a));
  return asked;
}

/** A square of the paint sheet, in pixels from its top left corner. */
type Tile = readonly [left: number, top: number, right: number, bottom: number];
const SIGN: Tile = [240, 258, 1024, 366];
const STEEL: Tile = [760, 376, 1016, 616];
const STONE: Tile = [756, 4, 1020, 252];
const CLOTH: Tile = [840, 640, 1016, 806];

function paint(geo: THREE.BufferGeometry, [l, t, r, b]: Tile, tint = 1): THREE.BufferGeometry {
  const g = geo.index ? geo : geo.clone();
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (l + (r - l) * uv.getX(i)) / 1024, 1 - (b + (t - b) * uv.getY(i)) / 1024);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(tint), 3));
  return g;
}

/** Six metres of netting with the name on it, along local X, readable from both sides. */
function board(wide: number, tall: number, low: number, posts: number[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const turn of [0, Math.PI]) parts.push(paint(new THREE.PlaneGeometry(wide, tall).translate(0, 0, 0.02).rotateY(turn).translate(0, low + tall / 2, 0), SIGN));
  for (const x of posts) parts.push(paint(new THREE.CylinderGeometry(0.045, 0.05, low + tall + 0.75, 6).translate(x, (low + tall + 0.75) / 2 - 0.6, 0), STEEL, 0.55));
  parts.push(paint(new THREE.BoxGeometry(wide, 0.05, 0.05).translate(0, low + tall, 0), CLOTH));
  parts.push(paint(new THREE.BoxGeometry(wide, 0.05, 0.05).translate(0, low, 0), CLOTH));
  return mergeGeometries(parts)!;
}

/** A hut with its stone footing carried down into the slope. */
function footed(hut: THREE.BufferGeometry, size: number): THREE.BufferGeometry {
  const base = paint(new THREE.BoxGeometry(10.2, 7, 8.6).translate(0, -3.3, 0), STONE, 0.9);
  return mergeGeometries([hut.clone(), base])!.scale(size, size, size);
}

async function make(): Promise<RaceArt> {
  const art = await loadArt(() => undefined);
  if (art.missing.length > 8) throw new Error('the mountain pack did not load');
  const firs = [0, 1, 2].map((k) => ({
    near: branches(art.fir.near[k]!),
    mid: branches(art.fir.mid[k]!),
    far: picture(k),
  }));
  const stones = [art.rocksFar[0]!, art.rocksFar[2]!, art.rocks[5]!, art.rocks[6]!].map((g) => {
    const s = g.clone();
    s.computeBoundingBox();
    const b = s.boundingBox!;
    const wide = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    s.translate(-(b.min.x + b.max.x) / 2, 0, -(b.min.z + b.max.z) / 2).scale(1 / wide, 0.92 / b.max.y, 1 / wide);
    s.setAttribute('color', new THREE.BufferAttribute(new Float32Array(s.getAttribute('position').count * 3).fill(1), 3));
    s.computeVertexNormals();
    return s;
  });
  const p = art.prop;
  const wall = new THREE.MeshStandardMaterial({ map: art.props, vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
  // Things in the shade still see the bright snow all round them.
  wall.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.13, 0.18);');
  };
  return {
    firs,
    bough: boughMaterial(art.fir.boughColor),
    card: cardMaterial(art.fir.color, art.fir.normal),
    stones,
    crag: art.stone,
    powder: art.snow,
    wall,
    lamp: new THREE.MeshBasicMaterial({ map: art.props, color: new THREE.Color(3.4, 1.9, 0.8) }),
    cabin: footed(p['cabin']!, 0.56),
    cabinLamps: p['cabin_glow']!.clone().scale(0.56, 0.56, 0.56),
    chalet: footed(p['cabin']!, 0.74),
    chaletLamps: p['cabin_glow']!.clone().scale(0.74, 0.74, 0.74),
    // The roof has to sit where the old one did: people ride on it.
    gondola: p['gondola']!.clone().scale(1.24, 1.24, 1.24),
    tower: p['lift_tower']!,
    arch: p['arch']!,
    fence: board(6, 0.84, 0.36, [-3, 0, 3]),
    banner: board(6.4, 0.92, 1.15, [-3.2, 3.2]),
    kit: makeKit(art),
  };
}

// --- Trees ---------------------------------------------------------------------------------------------------------

/** The mountain's fir keeps its shade, bark and sway in the vertex colours. Here they go by another name. */
function branches(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = from.clone().scale(FIR, FIR, FIR);
  g.setAttribute('bough', g.getAttribute('color'));
  g.deleteAttribute('color');
  return g;
}

function picture(kind: number): THREE.BufferGeometry {
  const tall = (FIR_TALL[kind]! * FIR) / 0.98;
  const g = new THREE.BufferGeometry();
  const w = tall * 0.25;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w, -0.01 * tall, 0, w, -0.01 * tall, 0, -w, 0.99 * tall, 0, w, 0.99 * tall, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const u0 = (kind + 0.0025) * 0.25;
  const u1 = (kind + 0.9975) * 0.25;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, 0.5, u1, 0.5, u0, 1, u1, 1], 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  return g;
}

/** Needles let light through and bounce it about, so no side of a fir is ever black. */
const NEEDLE_GLOW = 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.30, 0.38, 0.48) * shadeOfTree;';

function boughMaterial(map: THREE.Texture): THREE.Material {
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 bough;\nvarying vec3 vBough;\nvarying vec3 vUpView;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBough = bough;\nvUpView = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBough;\nvarying vec3 vUpView;')
      .replace(
        '#include <map_fragment>',
        `vec4 needles = texture2D(map, vMapUv);
        float trunk = step(0.5, vBough.g);
        float shadeOfTree = mix(vBough.r, 1.0, 0.25);
        diffuseColor.rgb *= mix(needles.rgb, vec3(0.105, 0.082, 0.070), trunk) * shadeOfTree;
        diffuseColor.a = max(needles.a, trunk);`,
      )
      // Both sides of a bough catch the same light, or half of every tree goes dark.
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(normalize(vNormal) * 0.8 + vUpView * 0.45);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', NEEDLE_GLOW);
  };
  return mat;
}

function cardMaterial(map: THREE.Texture, normals: THREE.Texture): THREE.Material {
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['tLean'] = { value: normals };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAcross;\nvarying vec3 vToward;')
      .replace(
        '#include <begin_vertex>',
        `// Always turned to face you. The matrix behind it only moves and sizes it.
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vToward = normalize(vec3(cameraPosition.x - root.x, 0.0, cameraPosition.z - root.z) + vec3(0.0, 0.0, 1e-4));
        vAcross = vec3(vToward.z, 0.0, -vToward.x);
        vec3 transformed = vAcross * position.x + vec3(0.0, position.y, 0.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAcross;\nvarying vec3 vToward;\nuniform sampler2D tLean;')
      .replace(
        '#include <map_fragment>',
        `vec4 needles = texture2D(map, vMapUv);
        vec4 lean = texture2D(tLean, vMapUv);
        float shadeOfTree = mix(lean.a, 1.0, 0.25);
        diffuseColor.rgb *= needles.rgb * shadeOfTree;
        // Small copies of the picture average the gaps away. Give the tree its body back.
        diffuseColor.a = needles.a * (1.0 + smoothstep(120.0, 400.0, vViewPosition.z) * 0.6);`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `float faceDirection = 1.0;
        vec3 leaning = lean.xyz * 2.0 - 1.0;
        vec3 normal = normalize((viewMatrix * vec4(vAcross * leaning.x + vec3(0.0, leaning.y * 0.8 + 0.4, 0.0) + vToward * leaning.z, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`,
      )
      .replace('#include <emissivemap_fragment>', NEEDLE_GLOW);
  };
  return mat;
}
