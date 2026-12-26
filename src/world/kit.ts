import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Art } from '../alpine/art';
import { rnd } from './build';

/**
 * What stands beside a race and is made of real stuff: painted steel, timber, cloth, packed snow, and people. The models
 * and their one sheet come from tools/bake/race.py.
 */
export type KitName =
  | 'groomer' | 'ski_rack' | 'snowman' | 'trail_sign' | 'feather_flags' | 'race_gate_red' | 'race_gate_blue' | 'marker_pole'
  | 'felled_log' | 'start_hut' | 'ice_hut' | 'grandstand' | 'flag_red' | 'flag_white' | 'flag_navy' | 'arrow_right' | 'arrow_left' | 'chequer' | 'name_cloth';

export interface Kit {
  geo: Record<KitName, THREE.BufferGeometry>;
  mat: THREE.MeshStandardMaterial;
  crowd: THREE.MeshLambertMaterial;
  time: { value: number };
}

/** A square of the kit sheet, in pixels from its top left corner. */
type Tile = readonly [x: number, y: number, w: number, h: number];
const FLAGS: Tile = [768, 368, 256, 400];
const PANELS: Tile = [512, 640, 256, 256];
const CORNER: Tile = [256, 896, 256, 96];
const CHEQUER: Tile = [512, 960, 256, 64];
/** The resort's name, off the trail sign. */
const NAME: Tile = [512, 608, 256, 32];
const RUBBER: Tile = [928, 960, 96, 64];
const PACKED: Tile = [256, 736, 256, 160];

function tiled(geo: THREE.BufferGeometry, [x, y, w, h]: Tile, tint = 1, flip = false): THREE.BufferGeometry {
  const g = geo.index ? geo : geo.clone();
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const u = flip ? 1 - uv.getX(i) : uv.getX(i);
    uv.setXY(i, (x + 1 + u * (w - 2)) / 1024, 1 - (y + h - 1 - uv.getY(i) * (h - 2)) / 1024);
  }
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(tint), 3));
  return g;
}

const inTile = (u: number, v: number, [x, y, w, h]: Tile) => u * 1024 >= x && u * 1024 <= x + w && (1 - v) * 1024 >= y && (1 - v) * 1024 <= y + h;

/** How far each point may blow about, in metres along its own normal. Both faces of a cloth move the same way. */
function loosen(g: THREE.BufferGeometry, slack: (x: number, y: number, u: number, v: number) => number): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const out = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) out[i] = slack(p.getX(i), p.getY(i), uv.getX(i), uv.getY(i)) * (n.getZ(i) < 0 ? -1 : 1);
  g.setAttribute('slack', new THREE.BufferAttribute(out, 1));
  return g;
}

/** Only the triangles whose middle passes. */
function pick(g: THREE.BufferGeometry, keep: (x: number) => boolean): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const from = Array.from(g.index!.array);
  const idx: number[] = [];
  for (let i = 0; i < from.length; i += 3) {
    const [a, b, c] = [from[i]!, from[i + 1]!, from[i + 2]!];
    if (keep((p.getX(a) + p.getX(b) + p.getX(c)) / 3)) idx.push(a, b, c);
  }
  // Leave behind the points nothing uses any more.
  const used = [...new Set(idx)].sort((a, b) => a - b);
  const to = new Map(used.map((v, i) => [v, i]));
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color', 'slack']) {
    const at = g.getAttribute(name);
    const data = new Float32Array(used.length * at.itemSize);
    used.forEach((v, i) => {
      for (let k = 0; k < at.itemSize; k++) data[i * at.itemSize + k] = at.getComponent(v, k);
    });
    out.setAttribute(name, new THREE.BufferAttribute(data, at.itemSize));
  }
  return out.setIndex(idx.map((v) => to.get(v)!));
}

/** An arrow cloth on two posts, 2.9 m wide, for the outside of a hairpin. Reads the same way from the front only. */
function arrowBoard(right: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const back of [false, true]) {
    const g = new THREE.PlaneGeometry(2.9, 1.1, 8, 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, (1 - (p.getX(i) / 1.45) ** 2) * (back ? 0.09 : -0.11));
    if (back) g.rotateY(Math.PI);
    g.computeVertexNormals();
    parts.push(loosen(tiled(g.translate(0, 1.5, 0), CORNER, back ? 0.7 : 1, right === back), (x) => (1 - (x / 1.45) ** 2) * 0.35));
  }
  for (const x of [-1.47, 1.47]) {
    parts.push(loosen(tiled(new THREE.CylinderGeometry(0.035, 0.045, 2.9, 7).translate(x, 0.75, 0), RUBBER), () => 0));
    parts.push(loosen(tiled(new THREE.ConeGeometry(0.3, 0.2, 8, 1, true).translate(x, 0.04, 0), PACKED), () => 0));
  }
  for (const y of [0.96, 2.04]) parts.push(loosen(tiled(new THREE.BoxGeometry(2.94, 0.035, 0.035).translate(0, y, 0), RUBBER), () => 0));
  return mergeGeometries(parts)!;
}

/** A chequered cloth, 22 m by 1.7, hanging from y = 0. */
function chequerCloth(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const turn of [0, Math.PI]) {
    for (const x of [-7.3, 0, 7.3]) {
      const g = new THREE.PlaneGeometry(7.3, 1.7, 10, 3).translate(x, -0.85, 0.01);
      parts.push(loosen(tiled(g.rotateY(turn), CHEQUER), (_x, y) => (-y / 1.7) * 0.9));
    }
  }
  return mergeGeometries(parts)!;
}

/** The name on a cloth 14 m wide, laced between two wires, middle at the origin. */
function nameCloth(): THREE.BufferGeometry {
  const parts = [0, Math.PI].map((turn) => loosen(tiled(new THREE.PlaneGeometry(14, 1.62, 18, 2).translate(0, 0, 0.012).rotateY(turn), NAME), (x, y) => (1 - (y / 0.81) ** 2) * 0.8 * (1 - (x / 7) ** 8)));
  return mergeGeometries(parts)!;
}

export function makeKit(art: Art): Kit {
  const p = art.prop;
  const time = { value: 0 };
  const flag = 1.95;
  // The three flags stand 1.95 m apart, each with its pole 0.42 m left of its middle.
  const flags = loosen(p['feather_flags']!.clone(), (x, _y, u, v) => (inTile(u, v, FLAGS) ? THREE.MathUtils.clamp((((x + 0.42 + flag) % flag) + flag) % flag / 0.86, 0, 1) : 0));
  const gate = (name: string) => loosen(p[name]!.clone(), (x, _y, u, v) => (inTile(u, v, PANELS) ? Math.max(0, 1 - (x / 0.785) ** 2) * 0.4 : 0));
  const still = (name: string) => loosen(p[name]!.clone(), () => 0);
  const one = (k: number) => pick(flags, (x) => Math.round(x / flag) === k).translate(-k * flag, 0, 0);
  return {
    geo: {
      groomer: still('groomer'),
      ski_rack: still('ski_rack'),
      snowman: still('snowman'),
      trail_sign: still('trail_sign'),
      feather_flags: flags,
      race_gate_red: gate('race_gate_red'),
      race_gate_blue: gate('race_gate_blue'),
      marker_pole: still('marker_pole'),
      felled_log: still('felled_log'),
      start_hut: still('start_hut'),
      ice_hut: still('ice_hut'),
      grandstand: still('grandstand'),
      flag_red: one(-1),
      flag_white: one(0),
      flag_navy: one(1),
      arrow_right: arrowBoard(true),
      arrow_left: arrowBoard(false),
      chequer: chequerCloth(),
      name_cloth: nameCloth(),
    },
    mat: kitMaterial(art.kit, time),
    crowd: crowdMaterial(art.crowd, time),
    time,
  };
}

/** Sheet times baked shade. The sheet's alpha says how rough it is: glass and paint catch the sky, cloth and snow do not. */
function kitMaterial(map: THREE.Texture, time: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['wind'] = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float slack;\nuniform float wind;\nvarying vec3 vKitUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vKitUp = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
        if (slack != 0.0) {
          vec3 stood = position;
          #ifdef USE_INSTANCING
            stood += instanceMatrix[3].xyz;
          #endif
          // A wave that starts at the pole and runs out to the loose edge, where it cracks.
          float run = dot(stood, vec3(0.9, 1.7, 0.7)) - wind * 6.5;
          transformed += normal * slack * (sin(run) * 0.10 + sin(run * 2.3 + 1.1) * 0.045);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKitUp;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat kitRough = clamp(sampledDiffuseColor.a, 0.05, 1.0);\ndiffuseColor.a = 1.0;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kitRough;')
      .replace(
        '#include <emissivemap_fragment>',
        `// Bright snow all round fills the shade, and whatever is polished shows some sky.
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.13, 0.18);
        {
          vec3 eye = normalize(vViewPosition);
          float polish = 1.0 - smoothstep(0.08, 0.5, kitRough);
          float glance = 0.05 + 0.95 * pow(1.0 - clamp(dot(normal, eye), 0.0, 1.0), 4.0);
          float skyward = smoothstep(-0.5, 0.9, dot(reflect(-eye, normal), vKitUp));
          totalEmissiveRadiance += mix(vec3(0.62, 0.68, 0.76), vec3(0.34, 0.50, 0.78), skyward) * polish * glance * 0.8;
        }`,
      );
  };
  return mat;
}

function crowdMaterial(map: THREE.Texture, time: { value: number }): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['wind'] = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 mood;\nuniform float wind;')
      // Some jump, some rock on their heels, nobody keeps time with the next one.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += abs(sin(wind * (3.6 + mood.x) + mood.x * 40.0)) * mood.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.12, 0.14, 0.18);');
  };
  return mat;
}

/** Everyone in the stand: cut-outs of real riders, standing in their rows and facing the run. In the stand's own space. */
export function crowdGeometry(seed: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const col: number[] = [];
  const mood: number[] = [];
  const idx: number[] = [];
  for (let r = 4; r >= 0; r--) {
    for (let k = 0; k < 21; k++) {
      const n = seed + r * 31 + k * 7.7;
      if (rnd(n) < 0.16) continue;
      const x = -8.5 + k * 0.85 + (rnd(n + 1) - 0.5) * 0.34;
      const y = 0.66 + r * 0.9 + 0.035;
      const z = 1.75 - r * 1.4 + (rnd(n + 2) - 0.5) * 0.24;
      const tall = 2.55 * (0.9 + rnd(n + 3) * 0.13);
      const w = tall / 4;
      const who = Math.floor(rnd(n + 4) * 8);
      const flip = rnd(n + 5) < 0.5;
      const turn = (rnd(n + 6) - 0.5) * 0.7;
      const at = pos.length / 3;
      const [u0, u1] = [(who + 0.01) / 8, (who + 0.99) / 8];
      const shade = 0.78 + rnd(n + 7) * 0.24;
      const warm = 0.94 + rnd(n + 8) * 0.12;
      for (const [sx, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
        pos.push(x + sx * w * Math.cos(turn), y - tall * 0.045 + v * tall, z - sx * w * Math.sin(turn));
        nor.push(Math.sin(turn) * 0.7, 0.55, Math.cos(turn) * 0.7);
        uvs.push(sx < 0 !== flip ? u0 : u1, v);
        // The row in front keeps the light off their boots.
        const low = v ? 1 : 0.6;
        col.push(shade * low, shade * low, shade * low * warm);
        mood.push(rnd(n + 9), rnd(n + 10) < 0.45 ? 0.16 : 0.03);
      }
      idx.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('mood', new THREE.Float32BufferAttribute(mood, 2));
  return g.setIndex(idx);
}

// --- Colour on the snow --------------------------------------------------------------------------------------------

/** Marks sprayed on the snow. They lie on it, break up over the grain of it, and can carry a light that runs downhill. */
export class Dye {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private how: number[] = [];

  get triangles(): number {
    return this.pos.length / 9;
  }

  /**
   * `at(u, v)` gives the point for u across (-1..1) and v along (0..1). `long` is the length in metres and `wide` half the
   * width. A plain line, or arrows pointing the way v runs. `glow` is how much light it gives off by itself.
   */
  ribbon(at: (u: number, v: number) => THREE.Vector3, o: { long: number; wide: number; rows?: number; cols?: number; color: number; arrows?: boolean; glow?: number }): this {
    const rows = o.rows ?? Math.max(1, Math.ceil(o.long / 1.5));
    const cols = o.cols ?? Math.max(1, Math.ceil(o.wide / 0.8));
    const c = new THREE.Color(o.color);
    const put = (u: number, v: number) => {
      const p = at(u, v);
      this.pos.push(p.x, p.y, p.z);
      this.uv.push(u * o.wide, v * o.long);
      this.col.push(c.r, c.g, c.b);
      this.how.push(o.arrows ? 1 : 0, o.glow ?? 0, o.wide, o.long);
    };
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const [v0, v1] = [i / rows, (i + 1) / rows];
        const [u0, u1] = [(j / cols) * 2 - 1, ((j + 1) / cols) * 2 - 1];
        put(u0, v0), put(u1, v0), put(u0, v1);
        put(u1, v0), put(u1, v1), put(u0, v1);
      }
    }
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('how', new THREE.Float32BufferAttribute(this.how, 4));
    return g;
  }
}

const NOISE = `
  float sHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float sNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y); }`;

export function dyeMaterial(time: () => { value: number }): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['wind'] = time();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 how;\nvarying vec4 vHow;\nvarying vec2 vOn;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHow = how;\nvOn = uv;\nvGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vHow;\nvarying vec2 vOn;\nvarying vec2 vGround;\nuniform float wind;\nfloat dyeLight = 0.0;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float near_ = 1.0 - smoothstep(12.0, 60.0, vViewPosition.z);
          float grain = sNoise(vGround * 2.2) * 0.55 + mix(0.5, sNoise(vGround * 9.0), near_) * 0.45;
          // Metres in from the nearest edge, all the way round.
          float in_ = min(vHow.z - abs(vOn.x), min(vOn.y, vHow.w - vOn.y));
          float cover;
          float pulse = 0.0;
          if (vHow.x > 0.5) {
            float step_ = vOn.y + abs(vOn.x) * 0.55;
            float f = fract(step_ / 2.5);
            float edge = max(fwidth(step_) / 2.5, 0.015);
            cover = smoothstep(0.0, 0.05 + edge, f - grain * 0.07) * smoothstep(0.0, 0.05 + edge, 0.46 - f - grain * 0.07) * smoothstep(0.0, 0.35, in_ - grain * 0.25);
            // The light runs down the arrows, the way you should go.
            pulse = pow(0.5 + 0.5 * sin(floor(step_ / 2.5) * 1.6 - wind * 7.0), 3.0);
          } else {
            cover = smoothstep(0.0, 0.10 + 0.12 * vHow.z, in_ - grain * 0.30 * min(vHow.z, 1.0));
          }
          diffuseColor.a = cover * mix(0.74, 1.0, grain) * 0.95;
          diffuseColor.rgb *= 0.75 + grain * 0.4;
          dyeLight = vHow.y * (0.55 + 1.6 * pulse);
          if (diffuseColor.a < 0.02) discard;
        }`,
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (dyeLight + vec3(0.10, 0.12, 0.16));');
  };
  return mat;
}

/** Snow that people and machines have piled up: groomed on top, cut clean down the sides. */
export function packedMaterial(powder: () => { value: THREE.Texture }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['tPowder'] = powder();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPackPos;\nvarying vec3 vPackN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPackPos = position;\nvPackN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPackPos;\nvarying vec3 vPackN;\nuniform sampler2D tPowder;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float packTop = smoothstep(0.45, 0.75, abs(vPackN.y));
        float packFar = vViewPosition.z;
        {
          // Down a cut face you see how it was laid: one push of the blade on top of the last.
          float bed = vPackPos.y * 2.6 + sNoise(vPackPos.xz * 0.5) * 1.1;
          float seam = smoothstep(0.10, 0.02, abs(fract(bed) - 0.5)) * (1.0 - packTop) * (1.0 - smoothstep(40.0, 140.0, packFar));
          float lump = sNoise(vec2(vPackPos.x + vPackPos.z, vPackPos.y) * 3.0);
          diffuseColor.rgb *= mix(1.0, 0.80, seam) * mix(1.0, 0.86 + 0.2 * lump, 1.0 - packTop);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec2 q = packTop > 0.5 ? vPackPos.xz : vec2(vPackPos.x + vPackPos.z, vPackPos.y);
          vec2 lie = (texture2D(tPowder, q * 0.071).rg - 0.5) * 0.35 + (texture2D(tPowder, q * 0.41).rg - 0.5) * 0.45 * (1.0 - smoothstep(12.0, 80.0, packFar));
          // The comb behind the groomer leaves ribs a hand apart.
          lie.x += cos(vPackPos.x * 26.0) * 0.16 * packTop * (1.0 - smoothstep(8.0, 45.0, packFar));
          vec3 bump = packTop > 0.5 ? vec3(lie.x, 0.0, lie.y) : vec3(lie.x, lie.y, 0.0);
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz * faceDirection);
        }`,
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.08, 0.11, 0.17);');
  };
  return mat;
}
