import * as THREE from 'three';
import {
  ACT_LEN,
  CHUNK_LEN,
  CREVASSE_WALL,
  baseHeight,
  cliffAt,
  crevasseNear,
  obstaclesIn,
  rimHeight,
  spiresIn,
  trackCenter,
  tunnelAt,
  tunnelOf,
  course,
  featureStart,
  halfAt,
  inLane,
  secretAt,
  SECRET_HALF,
  sectionsBetween,
  cableOf,
  roofAt,
  zoneAt,
  lakeAt,
  lakeShore,
} from './terrain';
import { ZONES, zoneOf, type Zone } from './zones';
import { laneMask, routeAt, routesBetween } from './shortcuts';
import { buildRoute, showCurtain } from './world/routes';
import { LIFT_LENGTH, Materials, buildCurtain, buildFeature, buildLift, buildArch, buildPads, buildSection, buildTunnel, type Lift } from './world/features';
import { padsIn } from './boostSnow';
import { cabinGeometry, gondolaGeometry, logGeometry, poleGeometry, rockGeometry, spireGeometry, treeGeometry } from './world/props';
import { rnd } from './world/build';
import {
  PER_CHUNK,
  bannerGeometry,
  buildGrandstand,
  buildStartHouse,
  chaletGeometry,
  dressChunk,
  fenceGeometry,
  flagsGeometry,
  rackGeometry,
  signGeometry,
  slalomGeometry,
  snowcatGeometry,
  snowmanGeometry,
  type Kind,
} from './world/resort';
import { CRAG_GLSL, plainSheet, stoneMaterial } from './world/realism';
import { loadRaceArt, type RaceArt } from './world/alpine';
import { mistRings, mountainRing, skyMesh, skyUniforms } from './world/sky';

import { Range } from './world/range';

export { SUN_DIR } from './world/sky';

const AHEAD = 8;
const BEHIND = 2;
const SLOTS = AHEAD + BEHIND + 1;
const ROWS = CHUNK_LEN / CREVASSE_WALL; // a vertex row on every crevasse edge
const HALF_WIDTH = 84;
const DETAIL_AHEAD = 3; // chunks with full trees and shadows
const VIEW = AHEAD * CHUNK_LEN;
const LIFTS = [330, 1560]; // start of each ski lift within an act

const TOWER_OFF = 70;
const TOWER_WIDTH = 21;
const TOWER_TALL = 156;

export interface Look {
  haze: THREE.Color;
  sun: THREE.Color;
  sunPower: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiPower: number;
  fogNear: number;
  fogFar: number;
  inTunnel: number;
}

const { lerp, smoothstep } = THREE.MathUtils;

/** Zone colours, converted once. */
const PALETTE = ZONES.map((z) => {
  const c = (hex: number) => new THREE.Color(hex);
  return {
    haze: c(z.haze),
    mid: c(z.skyMid),
    top: c(z.skyTop),
    sun: c(z.sun),
    hemiSky: c(z.hemiSky),
    hemiGround: c(z.hemiGround),
    snow: c(z.snow),
    rock: c(z.rock),
    glow: c(z.glow),
    zone: z,
  };
});
/** The same firs under three skies. */
const PINE = [new THREE.Color(1, 1, 1), new THREE.Color(0.86, 0.95, 1.08), new THREE.Color(1.1, 0.94, 0.86)];
const paletteOf = (index: number) => PALETTE[index % PALETTE.length]!;

/** Snow carved by hundreds of skis. The long curved grooves are what make speed readable. */
function snowTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const k = size / 1024;
  g.fillStyle = '#eef2fa';
  g.fillRect(0, 0, size, size);
  // Wind-packed mottling under the tracks.
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = (20 + Math.random() * 90) * k;
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = Math.random() < 0.5 ? '255,255,255' : '190,208,238';
    blot.addColorStop(0, `rgba(${tone},0.2)`);
    blot.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const groove = (x: number, sway: number, waves: number, phase: number, width: number, alpha: number) => {
    // Drawn wrapped, so the tile is seamless. A groove is a blue shadow beside a lit ridge.
    for (const wrap of [-size, 0, size]) {
      for (const [dx, color] of [
        [0, `rgba(112,146,206,${alpha})`],
        [width * 0.9, `rgba(255,255,255,${Math.min(1, alpha + 0.35)})`],
      ] as const) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        for (let y = 0; y <= size; y += 16 * k) {
          g.lineTo(x + wrap + dx + Math.sin((y / size) * Math.PI * 2 * waves + phase) * sway, y);
        }
        g.stroke();
      }
    }
  };
  for (let i = 0; i < 34; i++) {
    groove(Math.random() * size, (Math.random() - 0.5) * 90 * k, 1, Math.random() * 6, (1 + Math.random() * 4) * k, 0.04 + Math.random() * 0.1);
  }
  // Pairs of sweeping turns, the way a skier actually carves.
  for (let i = 0; i < 9; i++) {
    const x = Math.random() * size;
    const sway = (60 + Math.random() * 130) * k;
    const phase = Math.random() * 6;
    for (const gap of [0, 30 * k]) groove(x + gap, sway, 1 + (i % 2), phase, (3 + Math.random() * 3) * k, 0.2);
  }
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.7)' : 'rgba(130,160,212,0.22)';
    g.fillRect(Math.random() * size, Math.random() * size, (1 + Math.random() * 3) * k, (3 + Math.random() * 18) * k);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function snowMaterial(map: THREE.Texture, phone: boolean, rich: boolean, time: { value: number }, crag: { value: THREE.Texture }, powder: { value: THREE.Texture }): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  // Snow covers most of the screen, so the light version uses the cheapest lit material there is.
  if (phone) map.anisotropy = 4;
  const mat = phone
    ? new THREE.MeshLambertMaterial({ map, vertexColors: true })
    : new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.8 });
  if (!phone) {
    mat.bumpMap = map;
    mat.bumpScale = 1.5;
  }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = time;
    shader.uniforms['tCrag'] = crag;
    shader.uniforms['tPowder'] = powder;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowPos;\nvarying vec3 vSnowN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvSnowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSnowN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSnowPos;
        varying vec3 vSnowN;
        uniform float uTime;
        uniform sampler2D tPowder;
        ${CRAG_GLSL}
        vec3 cragLean = vec3(0.0, 1.0, 0.0);
        float cellHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float cellNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(cellHash(i), cellHash(i + vec2(1, 0)), f.x), mix(cellHash(i + vec2(0, 1)), cellHash(i + vec2(1, 1)), f.x), f.y); }`)
      // Ski tracks belong on snow. Bare rock (dark vertex colour) keeps none of them.
      .replace('#include <map_fragment>', `
        float wall = 1.0 - smoothstep(0.3, 0.62, vColor.b);
        float bareRock = 0.0;
        vec3 cragColor = vec3(0.0);
        if (wall > 0.01) {
          cragAt(vSnowPos, normalize(vSnowN), distance(cameraPosition, vSnowPos), wall, vColor.rgb, cragColor, cragLean, bareRock);
          // Where the wall holds snow it is snow, whatever the ground underneath is painted.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 1.0), wall);
        }
        #include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, cragColor, bareRock);`)
      // The paint underneath says where rock may show. It is not the colour of it.
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vColor, vec3(1.0), wall);')
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Drifts, wind crust and loose grain, from the same sheet the open mountain's snow is made of.
        {
          float far = length(vViewPosition);
          vec2 wp = vSnowPos.xz;
          vec2 lie = (texture2D(tPowder, vec2(wp.x * 0.8 - wp.y * 0.6, wp.x * 0.6 + wp.y * 0.8) * 0.0187).rg - 0.5) * 0.34;
          lie += (texture2D(tPowder, wp * 0.071 + 0.37).rg - 0.5) * 0.3 * (1.0 - smoothstep(40.0, 240.0, far));
          #ifdef RICH_SNOW
            lie += (texture2D(tPowder, wp * 0.41).rg - 0.5) * 0.3 * (1.0 - smoothstep(12.0, 80.0, far));
            lie += (texture2D(tPowder, vec2(wp.x * 0.77 + wp.y * 0.64, wp.y * 0.77 - wp.x * 0.64) * 1.9).rg - 0.5) * 0.4 * (1.0 - smoothstep(4.0, 24.0, far));
          #endif
          normal = normalize(normal + (viewMatrix * vec4(lie.x, 0.0, lie.y, 0.0)).xyz * (1.0 - bareRock));
        }
        normal = normalize(mix(normal, (viewMatrix * vec4(cragLean, 0.0)).xyz, bareRock));
`)
      .replace('#include <opaque_fragment>', `
        vec3 toEye = cameraPosition - vSnowPos;
        float eyeDist = length(toEye);
        vec3 eyeDir = toEye / eyeDist;
        #if NUM_DIR_LIGHTS > 0
          vec3 sunTint = min(directionalLights[0].color, vec3(2.6));
          vec3 sunView = directionalLights[0].direction;
        #else
          vec3 sunTint = vec3(1.0);
          vec3 sunView = vec3(0.0, 1.0, 0.0);
        #endif
        #ifdef LITE_SNOW
          // Cheap stand-in for sky reflections, which this material does not sample.
          outgoingLight += diffuseColor.rgb * vec3(0.07, 0.11, 0.21);
        #endif
        // Cloud shadows sliding down the mountain.
        vec2 drift = vSnowPos.xz * 0.0085 + vec2(uTime * 0.035, uTime * 0.02);
        float cloud = cellNoise(drift) * 0.65 + cellNoise(drift * 2.7 + 9.0) * 0.35;
        outgoingLight *= mix(vec3(1.0), vec3(0.62, 0.7, 0.88), smoothstep(0.5, 0.72, cloud));
        // Looking toward the sun, light scatters through the snow and the surface glows warm.
        float glaze = pow(max(0.0, dot(reflect(-normalize(vViewPosition), normal), sunView)), 9.0);
        // Grazing light skims the snow and picks up the sky: a cool sheen toward the horizon, like real powder.
        float facing = max(dot(normal, normalize(vViewPosition)), 0.0);
        // Clamped: a hair over 1 would hand pow a negative number, which makes NaN, which the bloom smears into black boxes.
        outgoingLight += vec3(0.1, 0.13, 0.19) * pow(clamp(1.0 - facing, 0.0, 1.0), 2.5) * (1.0 - bareRock);
        // Stone in the shade still sees the bright snow all round it.
        outgoingLight += cragColor * vec3(0.17, 0.21, 0.28) * bareRock;
        float sunOn = 1.0;
        #if NUM_DIR_LIGHTS > 0
          // Light and shade the way snow really takes them. directLight still holds the sun after its shadow test.
          float sunSeen = clamp(dot(directLight.color, vec3(0.333)) / max(dot(directionalLights[0].color, vec3(0.333)), 1e-3), 0.0, 1.0);
          sunOn = sunSeen * clamp(dot(normal, sunView), 0.0, 1.0);
          float onSnow = 1.0 - bareRock;
          // Shade is lit by the whole bright sky, so in Steep it is a light, clear blue, never heavy navy.
          // Take the shade's brightness, lift it, and give it a softer blue than the sky light alone paints.
          float inShade = 1.0 - smoothstep(0.0, 0.14, sunOn);
          float shadeLum = dot(outgoingLight, vec3(0.3, 0.59, 0.11));
          vec3 softShade = shadeLum * vec3(0.7, 0.92, 1.3) * 1.42 + vec3(0.006, 0.014, 0.034);
          outgoingLight = mix(outgoingLight, softShade, inShade * 0.75 * onSnow);
          // Only where the sun gets to it.
          outgoingLight += sunTint * vec3(1.0, 0.82, 0.62) * glaze * 0.17 * onSnow * smoothstep(0.0, 0.2, sunOn);
          // Sunlit snow is the brightest thing on the mountain: push it to a clean, slightly warm white.
          outgoingLight *= mix(vec3(1.0), vec3(1.1, 1.07, 1.02), smoothstep(0.08, 0.4, sunOn) * onSnow);
        #endif
        // Single ice grains that flash as the view angle changes. The cells shrink as you come closer, so a grain is
        // always a point of light a pixel or two across, never a flake of paper.
        #ifdef RICH_SNOW
          #define GRAIN_REACH 90.0
        #else
          #define GRAIN_REACH 60.0
        #endif
        if (eyeDist < GRAIN_REACH) {
          float fine = exp2(floor(log2(clamp(420.0 / eyeDist, 6.0, 160.0))));
          vec3 cell = mod(vSnowPos, 16.0) * fine;
          vec3 grain = floor(cell);
          float dot1 = 1.0 - smoothstep(0.2, 0.5, length(fract(cell) - 0.5));
          float id = fract(sin(dot(grain, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float turn = fract(id * 31.0 + dot(eyeDir, vec3(11.0, 5.0, 8.0)));
          float spark = step(0.982, id) * smoothstep(0.84, 1.0, turn) * dot1 * (1.0 - eyeDist / GRAIN_REACH);
          #ifndef RICH_SNOW
            outgoingLight += spark * 5.0 * (1.0 - bareRock) * sunTint * 0.6;
          #else
            // Each grain splits the sun like a tiny prism, and only grains the sun reaches can flash.
            vec3 prism = 0.55 + 0.45 * cos(6.2831 * (id * 17.0 + vec3(0.0, 0.33, 0.67)));
            outgoingLight += spark * 6.0 * (1.0 - bareRock) * sunTint * 0.6 * mix(vec3(1.0), prism, 0.45) * (0.25 + 0.75 * smoothstep(0.05, 0.3, sunOn));
          #endif
        }
        #include <opaque_fragment>`);
  };
  if (phone) mat.defines = { ...mat.defines, LITE_SNOW: '' };
  if (rich) mat.defines = { ...mat.defines, RICH_SNOW: '' };
  return mat;
}

/** A growable-by-design fixed pool of instances, refilled whenever the window of chunks moves. */
class Pool {
  readonly mesh: THREE.InstancedMesh;

  /** Put on the real model once it has been decoded. */
  dress(geo: THREE.BufferGeometry, mat: THREE.Material) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    this.mesh.material = mat;
  }

  private n = 0;

  constructor(parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, private cap: number, shadow: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = shadow;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  begin() {
    this.n = 0;
  }

  put(m: THREE.Matrix4, tint?: THREE.Color) {
    if (this.n >= this.cap) return;
    if (tint) this.mesh.setColorAt(this.n, tint);
    this.mesh.setMatrixAt(this.n++, m);
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

interface Slot {
  chunk: number;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
}

/** Streams the mountain around the rider: terrain, forest, structures, tunnels, sky. */
export class World {
  readonly group = new THREE.Group();

  private cols: number;
  private slots: Slot[] = [];
  private heights: Float32Array;
  private here = NaN;
  private dirty = true;
  private hidden = new Set<string>();
  private smashed = new Set<string>();

  private snow: THREE.CanvasTexture;
  /** Anything else made of snow can wear this too. It carries the ski tracks, the shade and the sparkle. */
  readonly snowMat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  private propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  private mats = new Materials();
  private crag = { value: plainSheet() as THREE.Texture };
  private powder = { value: plainSheet() as THREE.Texture };
  private stoneMat = stoneMaterial(this.crag);
  /** The wind in the flags. */
  private kitTime: { value: number } | null = null;
  /** Everything borrowed from the open mountain. Until it lands, the painted stand-ins do. */
  private art: { near: Pool[]; mid: Pool[]; far: Pool[]; stones: Pool[] } | null = null;
  private gone = false;

  private trees: Pool[];
  private farTrees: Pool[];
  private rocks: Pool[];
  private spires: Pool[];
  private logs: Pool;
  private poles: Pool;
  private cabins: Pool;
  private lamps: Pool;
  private resort: Record<Kind, Pool>;
  private chaletLights: Pool;
  private pools: Pool[];

  private features = new Map<string, THREE.Group>();
  private lifts = new Map<number, Lift>();
  private range: Range;
  private gondolas: Pool;

  private tower = new THREE.Group();
  private towerMeshes: THREE.Mesh[];
  private towerKey = '';
  private towerLean = 0;
  private collapse = { fall: 0, s: -1, side: 1 };

  private uniforms = skyUniforms();
  private sky: THREE.Mesh;
  private backdrop = new THREE.Group();
  private current: Look = {
    haze: new THREE.Color(),
    sun: new THREE.Color(),
    sunPower: 1,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiPower: 1,
    fogNear: 90,
    fogFar: 460,
    inTunnel: 0,
  };
  private caveTint = new THREE.Color();

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private e = new THREE.Euler();

  /** `rich` turns on the close-up snow detail (wind ripples, prism glints). Everything but phones gets it. */
  constructor(private phone: boolean, rich = !phone) {
    this.snow = snowTexture(phone ? 512 : 1024);
    this.snowMat = snowMaterial(this.snow, phone, rich, this.uniforms.time, this.crag, this.powder);
    this.mats.time = this.uniforms.time;
    this.mats.powder = this.powder;
    this.mats.stone = this.stoneMat;
    this.range = new Range(VIEW + (BEHIND + 1) * CHUNK_LEN, this.snowMat);
    this.cols = phone ? 60 : 96;
    this.heights = new Float32Array((ROWS + 3) * (this.cols + 3));
    this.buildSlots();

    const each = (make: (z: Zone) => THREE.BufferGeometry, cap: number, shadow: boolean, mat: THREE.Material = this.propMat) =>
      ZONES.map((z) => new Pool(this.group, make(z), mat, cap, shadow));
    const chunksNear = DETAIL_AHEAD + BEHIND + 1;
    this.trees = each((z) => treeGeometry(z, !phone), chunksNear * 38, true);
    this.farTrees = each((z) => treeGeometry(z, false), SLOTS * 38, false);
    this.rocks = each((z) => rockGeometry(z), SLOTS * 7, true, this.stoneMat);
    this.spires = each(spireGeometry, SLOTS * 2, false, this.stoneMat);
    this.logs = new Pool(this.group, logGeometry(), this.propMat, 16, true);
    this.poles = new Pool(this.group, poleGeometry(), this.propMat, SLOTS * 10, false);
    const cabin = cabinGeometry();
    this.cabins = new Pool(this.group, cabin.solid, this.propMat, SLOTS, false);
    this.lamps = new Pool(this.group, cabin.glow, this.mats.glow, SLOTS, false);
    this.gondolas = new Pool(this.group, gondolaGeometry(), this.propMat, 44, false);
    // Resort dressing: one instanced mesh per kind. Light graphics casts no shadows from it and places less of it.
    const chalet = chaletGeometry();
    const dress = (geo: THREE.BufferGeometry, kind: Kind, shadow = false) => new Pool(this.group, geo, this.propMat, SLOTS * PER_CHUNK[kind], shadow && !phone);
    this.resort = {
      chalet: dress(chalet.solid, 'chalet', true),
      snowcat: dress(snowcatGeometry(), 'snowcat', true),
      rack: dress(rackGeometry(), 'rack', true),
      snowman: dress(snowmanGeometry(), 'snowman', true),
      sign: dress(signGeometry(), 'sign'),
      flags: dress(flagsGeometry(), 'flags'),
      fence: dress(fenceGeometry(), 'fence'),
      banner: dress(bannerGeometry(), 'banner'),
      gateRed: dress(slalomGeometry(0xe3273a), 'gateRed'),
      gateBlue: dress(slalomGeometry(0x1f6fe0), 'gateBlue'),
    };
    this.chaletLights = new Pool(this.group, chalet.glow, this.mats.glow, SLOTS * PER_CHUNK.chalet, false);
    this.pools = [...this.trees, ...this.farTrees, ...this.rocks, ...this.spires, this.logs, this.poles, this.cabins, this.lamps, ...Object.values(this.resort), this.chaletLights];

    this.towerMeshes = this.spires.map((pool) => {
      const mesh = new THREE.Mesh(pool.mesh.geometry, this.stoneMat);
      mesh.scale.set(TOWER_WIDTH, TOWER_TALL, TOWER_WIDTH);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.tower.add(mesh);
      return mesh;
    });
    this.tower.visible = false;
    this.group.add(this.tower);

    this.sky = skyMesh(this.uniforms, phone);
    this.backdrop.add(this.sky, mountainRing(this.uniforms), mistRings(this.uniforms, phone));
    this.group.add(this.backdrop, this.range.mesh);
    this.look(0);
    void loadRaceArt()
      .then((art) => {
        if (!this.gone) this.wear(art);
      })
      .catch((err: unknown) => console.warn('No mountain art for the races, keeping the painted pieces', err));
  }

  /** Swap the painted stand-ins for the open mountain's trees, stone, huts and lift. */
  private wear(art: RaceArt) {
    this.crag.value = art.crag;
    this.uniforms.tRock.value = art.crag;
    this.powder.value = art.powder;
    const near = (DETAIL_AHEAD + BEHIND + 1) * 38;
    const pool = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, shadow: boolean) => {
      const p = new Pool(this.group, geo, mat, cap, shadow);
      this.pools.push(p);
      return p;
    };
    this.art = {
      near: art.firs.map((f) => pool(this.phone ? f.mid : f.near, art.bough, near, true)),
      // Too far off for the shadow map to reach.
      mid: art.firs.map((f) => pool(f.mid, art.bough, near, false)),
      far: art.firs.map((f) => pool(f.far, art.card, SLOTS * 38, false)),
      stones: art.stones.map((g) => pool(g, this.stoneMat, SLOTS * 7, true)),
    };
    this.cabins.dress(art.cabin.clone(), art.wall);
    this.lamps.dress(art.cabinLamps.clone(), art.lamp);
    this.resort.chalet.dress(art.chalet.clone(), art.wall);
    this.chaletLights.dress(art.chaletLamps.clone(), art.lamp);
    this.resort.fence.dress(art.fence.clone(), art.wall);
    this.resort.banner.dress(art.banner.clone(), art.wall);
    this.gondolas.dress(art.gondola.clone(), art.wall);
    this.kitTime = art.kit.time;
    const { geo, mat } = art.kit;
    for (const [pool, name] of [
      [this.logs, 'felled_log'], [this.poles, 'marker_pole'], [this.resort.snowcat, 'groomer'], [this.resort.rack, 'ski_rack'], [this.resort.snowman, 'snowman'],
      [this.resort.sign, 'trail_sign'], [this.resort.flags, 'feather_flags'], [this.resort.gateRed, 'race_gate_red'], [this.resort.gateBlue, 'race_gate_blue'],
    ] as const) pool.dress(geo[name].clone(), mat);
    // Whatever already stands was built without the models: build it again.
    for (const [start, lift] of this.lifts) {
      this.drop(lift.group);
      this.lifts.delete(start);
    }
    for (const g of this.features.values()) this.drop(g);
    this.features.clear();
    this.queue.clear();
    this.here = NaN;
  }

  // --- Per frame -------------------------------------------------------------

  update(eye: THREE.Vector3, _dt: number, time: number): void {
    const s = -eye.z;
    const here = Math.floor(s / CHUNK_LEN);
    // Riding on, one chunk comes into view at a time, far off. Then each frame does one job, so none of them stalls.
    const moved = here !== this.here;
    const leap = moved && !(Math.abs(here - this.here) <= 1);
    if (moved) {
      this.here = here;
      this.dirty = true;
      for (let c = here - BEHIND; c <= here + AHEAD; c++) {
        const slot = this.slots[((c % SLOTS) + SLOTS) % SLOTS]!;
        if (slot.chunk !== c) this.fillTerrain(slot, c);
        // Nearest first, so hills hide what is behind them before it is shaded.
        slot.mesh.renderOrder = c - here + BEHIND;
      }
      this.streamStructures(s);
      if (leap) this.buildQueued(Infinity);
      const { snow, rock } = paletteOf(zoneAt(s));
      this.range.place((here - BEHIND) * CHUNK_LEN, snow, rock);
    }
    if (this.dirty && (!moved || leap)) {
      this.dirty = false;
      this.fillPools();
    } else if (!moved) this.buildQueued(1);
    this.placeTower(s);
    this.moveGondolas(s, time);
    this.look(s);
    this.uniforms.time.value = time;
    if (this.kitTime) this.kitTime.value = time;
    this.backdrop.position.copy(eye);
  }

  /** An ice curtain has been smashed: take it out of the lane until the next run. */
  smash(routeId: string): void {
    this.smashed.add(routeId);
    const g = this.features.get(`r${routeId}`);
    if (g) showCurtain(g, false);
  }

  hide(obstacleId: string): void {
    this.hidden.add(obstacleId);
    const piece = this.features.get(obstacleId);
    if (piece) piece.visible = false;
    this.dirty = true;
  }

  /** Stand a hidden obstacle back up: a rewind went back to before it was smashed. */
  show(obstacleId: string): void {
    if (!this.hidden.delete(obstacleId)) return;
    const piece = this.features.get(obstacleId);
    if (piece) piece.visible = true;
    this.dirty = true;
  }

  restore(): void {
    this.hidden.clear();
    for (const [key, g] of this.features) if (key.startsWith('curtain:')) g.visible = true;
    this.smashed.clear();
    for (const [key, g] of this.features) if (key.startsWith('r')) showCurtain(g, true);
    this.dirty = true;
  }

  setCollapse(fall: number, towerS: number, side: number): void {
    this.collapse.fall = fall;
    this.collapse.s = towerS;
    this.collapse.side = side;
  }

  /** Reflections baked from the current sky. Call again after a zone change if wanted. */
  environment(renderer: THREE.WebGLRenderer): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
    const { texture } = pmrem.fromScene(scene, 0, 0.1, 1000);
    pmrem.dispose();
    return texture;
  }

  /** Light and fog at `s`. Returns a shared object that the next call overwrites. */
  look(s: number): Look {
    const l = this.current;
    const act = Math.max(0, Math.round((s - tunnelOf(0).start) / ACT_LEN));
    const t = tunnelOf(act);
    // Zones swap deep in the tunnel, where neither sky can be seen.
    const k = smoothstep(s, t.start + 80, t.end - 80);
    const a = paletteOf(course.zone + act);
    const b = paletteOf(course.zone + act + 1);
    const dark = smoothstep(s, t.start - 4, t.start + 40) * (1 - smoothstep(s, t.end - 40, t.end + 4));
    l.inTunnel = dark;

    const u = this.uniforms;
    u.haze.value.lerpColors(a.haze, b.haze, k);
    u.mid.value.lerpColors(a.mid, b.mid, k);
    u.top.value.lerpColors(a.top, b.top, k);
    u.glow.value.lerpColors(a.glow, b.glow, k);
    u.snow.value.lerpColors(a.snow, b.snow, k);
    u.rock.value.lerpColors(a.rock, b.rock, k);
    u.aurora.value = lerp(a.zone.aurora, b.zone.aurora, k);
    u.embers.value = lerp(a.zone.embers, b.zone.embers, k);

    const cave = this.caveTint.copy(b.glow).multiplyScalar(0.35);
    cave.r += 0.1;
    cave.g += 0.24;
    cave.b += 0.4;
    l.haze.copy(u.haze.value).lerp(cave, dark * 0.75);
    l.sun.lerpColors(a.sun, b.sun, k);
    l.sunPower = lerp(a.zone.sunPower, b.zone.sunPower, k) * (1 - dark * 0.93);
    l.hemiSky.lerpColors(a.hemiSky, b.hemiSky, k).lerp(cave, dark);
    l.hemiGround.lerpColors(a.hemiGround, b.hemiGround, k).lerp(cave, dark * 0.8);
    l.hemiPower = lerp(lerp(a.zone.hemiPower, b.zone.hemiPower, k), 1.5, dark);
    l.fogNear = lerp(90, 25, dark);
    l.fogFar = lerp(460, 330, dark);
    return l;
  }

  // --- Terrain ---------------------------------------------------------------

  /** Sideways offset of a column. Columns are packed tighter on and near the run, out far enough for a hidden lane. */
  private offset(j: number): number {
    const t = (j / this.cols) * 2 - 1;
    const a = Math.abs(t);
    return Math.sign(t) * (a < 0.6 ? (a / 0.6) * 40 : 40 + ((a - 0.6) / 0.4) * (HALF_WIDTH - 40));
  }

  private buildSlots() {
    const { cols } = this;
    const index: number[] = [];
    for (let i = 0; i < ROWS; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j;
        const c = a + cols + 1;
        index.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
    const count = (ROWS + 1) * (cols + 1);
    for (let i = 0; i < SLOTS; i++) {
      const geo = new THREE.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) {
        geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
      }
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, this.snowMat);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.slots.push({ chunk: NaN, mesh });
    }
  }

  private fillTerrain(slot: Slot, chunk: number) {
    slot.chunk = chunk;
    const { cols, heights } = this;
    const geo = slot.mesh.geometry;
    const pos = geo.getAttribute('position').array as Float32Array;
    const nor = geo.getAttribute('normal').array as Float32Array;
    const col = geo.getAttribute('color').array as Float32Array;
    const uv = geo.getAttribute('uv').array as Float32Array;
    const wide = cols + 3;

    // One border row and column on each side, so normals match across chunks.
    const row = (i: number) => (chunk + i / ROWS) * CHUNK_LEN;
    const centres: number[] = [];
    const offs = Array.from({ length: cols + 3 }, (_, j) => this.offset(j - 1));
    for (let i = -1; i <= ROWS + 1; i++) {
      const s = row(i);
      const centre = trackCenter(s);
      centres.push(centre);
      for (let j = -1; j <= cols + 1; j++) heights[(i + 1) * wide + j + 1] = baseHeight(centre + offs[j + 1]!, -s);
    }

    const n = new THREE.Vector3();
    let k = 0;
    for (let i = 0; i <= ROWS; i++) {
      const s = row(i);
      const centre = centres[i + 1]!;
      const palette = paletteOf(zoneAt(s));
      const { snow, rock } = palette;
      const c = crevasseNear(s);
      const cut = c ? Math.min(1, (s - c.start) / CREVASSE_WALL, (c.end - s) / CREVASSE_WALL) : 0;
      const cave = tunnelAt(s) ? 1 : 0;
      const lane = routeAt(s);
      const secret = secretAt(s);
      const half = halfAt(s);
      const lake = lakeShore(s);
      for (let j = 0; j <= cols; j++, k++) {
        const off = offs[j + 1]!;
        const x = centre + off;
        const o = (i + 1) * wide + j + 1;
        const y = heights[o]!;
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = -s;

        const gx = (heights[o + 1]! - heights[o - 1]!) / (offs[j + 2]! - offs[j]!);
        // Rows shift sideways with the run, so take that back out of the downhill slope.
        const bend = centres[i + 2]! - centres[i]!;
        const gs = (heights[o + wide]! - heights[o - wide]! - gx * bend) / (2 * CREVASSE_WALL);
        n.set(-gx, 1, gs).normalize();
        nor[k * 3] = n.x;
        nor[k * 3 + 1] = n.y;
        nor[k * 3 + 2] = n.z;

        let r: number;
        let g: number;
        let b: number;
        if (cut > 0.01) {
          // Glacier ice inside a crevasse, darkening with depth.
          const band = 0.8 + 0.2 * Math.sin(x * 0.9 + s);
          r = 0.1 * band;
          g = 0.38 * band;
          b = 0.78 * band;
        } else {
          const run = Math.abs(off) < half || (lane && laneMask(x, s, lane) > 0.6) || (secret !== null && secret.w > 0.2 && Math.abs(x - secret.x) < SECRET_HALF) ? 1 : 0;
          // Under a frozen lake the snow goes icy blue, so the shore blends into the ice laid over it.
          const icy = lake > 0 ? 1 - smoothstep(Math.abs(off), lake - 1, lake + 2.5) : 0;
          // The run itself keeps its snow however steep it gets. Only a sheer cliff shows rock.
          const bare = smoothstep((run ? 0.4 : 0.74) - n.y, 0, 0.14);
          const band = (0.8 + 0.2 * Math.sin(y * 1.3 + s * 0.12)) * (0.92 + 0.08 * Math.sin(y * 4.1 + x));
          r = lerp(snow.r * (1 - run * 0.1), rock.r * band, bare);
          g = lerp(snow.g * (1 - run * 0.04), rock.g * band, bare);
          b = lerp(snow.b, rock.b * band, bare);
          if (icy > 0) {
            r = lerp(r, 0.6, icy * 0.8);
            g = lerp(g, 0.8, icy * 0.8);
            b = lerp(b, 0.96, icy * 0.8);
          }
          if (cave) {
            r = lerp(r, 0.42, 0.6);
            g = lerp(g, 0.74, 0.6);
            b = lerp(b, 0.95, 0.6);
          }
        }
        col[k * 3] = r;
        col[k * 3 + 1] = g;
        col[k * 3 + 2] = b;
        // Grooves follow the run, so they curve with it.
        uv[k * 2] = off / 10;
        uv[k * 2 + 1] = -s / 30;
      }
    }
    for (const name of ['position', 'normal', 'color', 'uv']) geo.getAttribute(name).needsUpdate = true;
  }

  // --- Props -----------------------------------------------------------------

  private fillPools() {
    const { m, q, p, sc, e, here } = this;
    for (const pool of this.pools) pool.begin();

    for (let c = here - BEHIND; c <= here + AHEAD; c++) {
      const zone = zoneAt((c + 0.5) * CHUNK_LEN) % ZONES.length;
      const near = c <= here + DETAIL_AHEAD;
      for (const o of obstaclesIn(c)) {
        if (this.hidden.has(o.id)) continue;
        p.set(o.x, o.y, o.z);
        if (o.type === 'log') {
          this.logs.put(m.compose(p, q.setFromEuler(e.set(0, 0, o.rot)), sc.set(o.r * 2, 1, 1)));
          continue;
        }
        q.setFromEuler(e.set(0, o.rot, 0));
        sc.setScalar(o.scale);
        const art = this.art;
        const pick = Math.floor(rnd(o.x * 1.7 + o.z * 0.31) * 997);
        if (o.type === 'tree') {
          p.y -= 0.15;
          if (!art) (near ? this.trees : this.farTrees)[zone]!.put(m.compose(p, q, sc));
          else {
            const tint = PINE[zone]!;
            // The picture turns itself, so it only wants a place and a size.
            if (!near) art.far[pick % 3]!.put(m.compose(p, q.identity(), sc), tint);
            else (Math.abs(c - here) <= 1 ? art.near : art.mid)[pick % 3]!.put(m.compose(p, q, sc), tint);
          }
        } else if (art) art.stones[pick % art.stones.length]!.put(m.compose(p, q, sc), paletteOf(zone).rock);
        else this.rocks[zone]!.put(m.compose(p, q, sc));
      }
      for (const sp of spiresIn(c)) {
        m.compose(p.set(sp.x, sp.y, sp.z), q.setFromEuler(e.set(0, sp.rot, 0)), sc.set(sp.width, sp.tall, sp.width));
        this.spires[zone]!.put(m);
      }
      if (c < 0) continue;

      for (let i = 0; i < 5; i++) {
        const s = c * CHUNK_LEN + i * 12 + 6;
        // Lakes have their own blue markers round the shore.
        if (crevasseNear(s, 1) || lakeAt(s) > 0) continue;
        for (const side of [-1, 1]) {
          const x = trackCenter(s) + side * (halfAt(s) + 0.5);
          // The mouth of a secret lane is left open.
          if (inLane(x, s, 1.5)) continue;
          m.compose(p.set(x, rimHeight(x, -s) - 0.1, -s), q.setFromEuler(e.set(0, 0, -side * 0.06)), sc.setScalar(1));
          this.poles.put(m);
        }
      }

      // A cabin on the odd quiet bank.
      const s = (c + 0.3 + rnd(c * 3.1) * 0.4) * CHUNK_LEN;
      const side = rnd(c * 7.7) < 0.5 ? -1 : 1;
      const cabin = trackCenter(s) + side * Math.max(35 + rnd(c) * 6, halfAt(s) + 8);
      let cabinSide = 0;
      if (rnd(c * 1.9) < 0.34 && cliffAt(s, side) < 0.02 && !tunnelAt(s, 120) && !crevasseNear(s, 10) && !inLane(cabin, s, 12) && !inLane(cabin, s - 8, 12) && !inLane(cabin, s + 8, 12)) {
        const x = cabin;
        m.compose(p.set(x, rimHeight(x, -s) + 0.6, -s), q.setFromEuler(e.set(0, side * (Math.PI / 2 - 0.3), 0)), sc.setScalar(0.95));
        this.cabins.put(m);
        this.lamps.put(m);
        cabinSide = side;
      }

      dressChunk(c, obstaclesIn(c), cabinSide, this.phone, (kind, at) => {
        this.resort[kind].put(at);
        if (kind === 'chalet') this.chaletLights.put(at);
      });
    }
    for (const pool of this.pools) pool.end();
  }

  /** Scenery that has come into view and still has to be built, nearest first. */
  private queue = new Map<string, () => void>();

  private buildQueued(most: number) {
    for (const [key, make] of this.queue) {
      if (most-- <= 0) return;
      this.queue.delete(key);
      make();
    }
  }

  /** Line up what has come into view and drop what has gone. Runs once per chunk travelled. */
  private streamStructures(s: number) {
    const from = s - BEHIND * CHUNK_LEN - 40;
    const to = s + VIEW + 60;
    const wanted = new Set<string>();
    const want = (key: string, make: () => THREE.Group | null) => {
      wanted.add(key);
      if (this.features.has(key) || this.queue.has(key)) return;
      this.queue.set(key, () => {
        const g = make() ?? new THREE.Group();
        g.visible = !this.hidden.has(key);
        this.features.set(key, g);
        this.group.add(g);
      });
    };
    for (let id = Math.max(0, Math.floor((from - featureStart(0)) / (featureStart(1) - featureStart(0))) - 1); featureStart(id) - 30 < to; id++) {
      want(`f${id}`, () => buildFeature(id, this.mats));
    }
    for (let act = Math.max(0, Math.floor(from / ACT_LEN) - 1); act * ACT_LEN < to; act++) {
      const t = tunnelOf(act);
      // Built in three pieces on different chunks, so no single frame pays for the whole mountain.
      if (t.end <= from) continue;
      if (t.start < to) want(`t${act}a`, () => buildTunnel(t, 'entrance', this.mats, this.phone));
      if (t.start + 70 < to) want(`t${act}b`, () => buildTunnel(t, 'cave', this.mats, this.phone));
      if (t.end < to) want(`t${act}c`, () => buildTunnel(t, 'exit', this.mats, this.phone));
    }
    for (const r of routesBetween(from, to)) {
      want(`r${r.id}`, () => {
        const g = buildRoute(r, this.mats, this.phone);
        showCurtain(g, !this.smashed.has(r.id));
        return g;
      });
    }
    for (const x of sectionsBetween(from, to)) {
      want(`x${x.type}${x.s}`, () => buildSection(x, this.mats));
      // A secret lane's cracked-ice pane is its own piece, so it can shatter and stay gone for the rest of the run.
      if (x.type === 'secret') {
        want(`curtain:${x.s}`, () => buildCurtain(x, this.mats));
      }
    }
    for (let c = Math.floor(from / CHUNK_LEN); c * CHUNK_LEN < to; c++) want(`pads${c}`, () => buildPads(padsIn(c), this.mats));
    if (from < 20) want('start', () => buildArch(this.mats, 12));
    if (from < 30) want('startHouse', () => buildStartHouse(this.mats, 4));
    if (course.length > from && course.length < to) want('finish', () => buildArch(this.mats, course.length));
    if (course.length > from && course.length - 40 < to) want('stand', () => buildGrandstand(this.mats, course.length));
    for (const [key, g] of this.features) {
      if (wanted.has(key)) continue;
      this.drop(g);
      this.features.delete(key);
    }

    const live = new Set<number>();
    for (let act = Math.max(0, Math.floor(from / ACT_LEN) - 1); act * ACT_LEN < to; act++) {
      for (const offset of LIFTS) {
        const start = act * ACT_LEN + offset;
        if (start > to || start + LIFT_LENGTH < from) continue;
        // Two sets of cables over one bridge would tangle.
        if (sectionsBetween(start - 20, start + LIFT_LENGTH + 20).some((x) => x.type === 'routes')) continue;
        // Nor run a lift through the trees a hidden lane cuts.
        if (routesBetween(start - 40, start + LIFT_LENGTH + 40).length) continue;
        live.add(start);
        const key = `lift${start}`;
        wanted.add(key);
        if (this.lifts.has(start) || this.queue.has(key)) continue;
        this.queue.set(key, () => {
          const lift = buildLift(start, this.mats);
          this.lifts.set(start, lift);
          this.group.add(lift.group);
        });
      }
    }
    for (const key of this.queue.keys()) if (!wanted.has(key)) this.queue.delete(key);
    for (const [start, lift] of this.lifts) {
      if (live.has(start)) continue;
      this.drop(lift.group);
      this.lifts.delete(start);
    }
  }

  /** The course changed: refill everything from the new one, keeping meshes and compiled shaders. */
  /** A speck of everything a course can be built from, for the graphics card to get ready before any of it comes into view. */
  samples(): THREE.Group {
    const speck = new THREE.BufferGeometry();
    const three = (...v: number[]) => new THREE.Float32BufferAttribute([...v, ...v, ...v], v.length);
    speck.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.001, 0, 0, 0, 0.001, 0], 3));
    speck.setAttribute('normal', three(0, 1, 0));
    speck.setAttribute('color', three(1, 1, 1));
    speck.setAttribute('uv', three(0, 0));
    const { solid, ice, glow, cave, lake, packed, dye, stone } = this.mats;
    const all = new THREE.Group();
    for (const m of [solid, ice, glow, cave, lake, packed, dye, stone, this.propMat, this.snowMat]) {
      if (!m) continue;
      const mesh = new THREE.Mesh(speck, m);
      mesh.castShadow = mesh.receiveShadow = m !== glow;
      all.add(mesh);
    }
    return all;
  }

  refresh() {
    for (const slot of this.slots) slot.chunk = NaN;
    for (const g of this.features.values()) this.drop(g);
    for (const lift of this.lifts.values()) this.drop(lift.group);
    this.features.clear();
    this.lifts.clear();
    this.queue.clear();
    this.here = NaN;
    this.restore();
    this.look(0);
  }

  private drop(g: THREE.Group) {
    this.group.remove(g);
    for (const o of g.children) (o as THREE.Mesh).geometry.dispose();
  }

  /** The cabin somebody is standing on, if anyone is. */
  boarded: { x: number; y: number; s: number; sway: number } | null = null;

  /** Cabins running down the cable car lines. Yours leaves the queue and races off with you. */
  private moveCabins(s: number, time: number) {
    const put = (x: number, y: number, at: number, yaw: number, sway: number) => {
      // The model hangs from its origin, with the roof 2.37 below it.
      this.q.setFromEuler(this.e.set(0, yaw, sway));
      this.p.set(x, y + 2.37 * 1.25, -at);
      this.gondolas.put(this.m.compose(this.p, this.q, this.sc.setScalar(1.25)));
    };
    const mine = this.boarded;
    if (mine) put(mine.x, mine.y - 0.02, mine.s, 0, -mine.sway * 0.14);
    for (const r of sectionsBetween(s - 60, s + VIEW)) {
      if (r.type !== 'routes') continue;
      const c = cableOf(r);
      const len = c.to - c.from;
      for (let i = 0; i < 9; i++) {
        const at = c.from + ((i * len) / 9 + time * 16) % len;
        if (mine && Math.abs(at - mine.s) < 9) continue;
        const roof = roofAt(c, at);
        put(roof.x, roof.y, at, 0, Math.sin(time * 1.4 + i * 2) * 0.05);
      }
    }
  }

  private moveGondolas(s: number, time: number) {
    this.gondolas.begin();
    this.moveCabins(s, time);
    for (const { path } of this.lifts.values()) {
      const spans = path.length - 1;
      for (let i = 0; i < 10; i++) {
        const up = i % 2 === 0;
        let u = (i / 10 + time * 0.012) % 1;
        if (up) u = 1 - u;
        const at = Math.min(spans - 1e-4, u * spans);
        const k = Math.floor(at);
        this.p.lerpVectors(path[k]!, path[k + 1]!, at - k);
        this.p.x += up ? 1.7 : -1.7;
        this.q.setFromEuler(this.e.set(0, 0, Math.sin(time * 1.3 + i * 2) * 0.05));
        this.gondolas.put(this.m.compose(this.p, this.q, this.sc.setScalar(1)));
      }
    }
    this.gondolas.end();
  }

  // --- Falling tower ---------------------------------------------------------

  private placeTower(s: number) {
    const { s: ts, side, fall } = this.collapse;
    const show = ts > 0 && ts > s - 160 && ts < s + VIEW + 30;
    this.tower.visible = show;
    if (!show) return;
    const key = `${ts}:${side}`;
    if (key !== this.towerKey) {
      this.towerKey = key;
      const centre = trackCenter(ts);
      const run = rimHeight(centre, -ts);
      const x = centre + side * TOWER_OFF;
      const y = run + Math.max(44, rimHeight(x, -ts) - run - 4);
      this.tower.position.set(x, y, -ts);
      // Come to rest on the far bank, but never lower than a safe arch over the run.
      const farX = centre - side * TOWER_OFF;
      const rest = Math.max(run + 46, rimHeight(farX, -ts) + 5);
      this.towerLean = Math.PI / 2 - Math.atan2(rest - y, TOWER_OFF * 2);
      const zone = zoneAt(ts) % ZONES.length;
      this.towerMeshes.forEach((mesh, i) => (mesh.visible = i === zone));
    }
    // Leaning +Z rotation tips the top toward -X, so the sign follows the side it stands on.
    const groan = fall > 0 && fall < 0.12 ? Math.sin(fall * 900) * 0.004 : 0;
    this.tower.rotation.z = side * (fall * this.towerLean + groan);
  }

  dispose(): void {
    this.gone = true;
    this.range.dispose();
    this.stoneMat.dispose();
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    this.backdrop.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      m?.dispose();
    });
    this.snow.dispose();
    this.snowMat.dispose();
    this.propMat.dispose();
    this.mats.dispose();
  }
}

/** Kept here so callers can name the zone they are in without importing the palette. */
export const zoneName = (index: number): string => zoneOf(index).name;
