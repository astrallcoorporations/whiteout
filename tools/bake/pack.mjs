/**
 * Packs assets/alpine_*.png and the alpine GLBs into public/cdn-assets/alpine.stow.
 *
 *   node tools/bake/pack.mjs [--only=alpine_fir_color,fir_a]
 *
 * It uses StowKit's own encoders and container, so StowKitLoader reads the result like any other pack, but it does three
 * things `stowkit build` cannot: it keeps vertex colours (as the Draco COLOR attribute), it builds linear mipmaps for data
 * textures, and it runs rate-distortion optimisation on UASTC so the pack stays small. `stowkit build` would rebuild this
 * pack without them, so use this script for `alpine` and stowkit for the others.
 *
 * Needs @series-inc/stowkit-cli: set STOWKIT_CLI to its folder, or have it in npm's npx cache (`npx @series-inc/stowkit-cli version`).
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const assets = path.join(root, 'assets');

function findCli() {
  if (process.env.STOWKIT_CLI) return process.env.STOWKIT_CLI;
  const tries = [path.join(root, 'node_modules')];
  const npx = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.npm'), process.env.LOCALAPPDATA ? 'npm-cache/_npx' : '_npx');
  if (fs.existsSync(npx)) for (const d of fs.readdirSync(npx)) tries.push(path.join(npx, d, 'node_modules'));
  for (const t of tries) {
    const p = path.join(t, '@series-inc/stowkit-cli');
    if (fs.existsSync(path.join(p, 'dist/cli.js'))) return p;
  }
  throw new Error('stowkit-cli not found. Set STOWKIT_CLI to its folder.');
}

/**
 * srgb: gamma-correct mipmaps. wrap: mipmaps wrap round the edges. rdo: UASTC rate-distortion lambda (0 = off; higher is
 * smaller and rougher).
 */
const TEXTURES = {
  alpine_fir_color: { srgb: true, rdo: 1.0 },
  alpine_fir_normal: { rdo: 1.6 },
  alpine_bough_color: { srgb: true, rdo: 1.0 },
  alpine_bough_normal: { rdo: 1.6 },
  alpine_rock_normal: { rdo: 2.0 },
  alpine_snow: { wrap: true, rdo: 0.6 },
  alpine_rockface: { wrap: true, rdo: 1.0 },
  alpine_puff: { rdo: 1.0 },
  alpine_cloud: { rdo: 0.8 },
  alpine_grain: { rdo: 0.5 },
  alpine_props_color: { srgb: true, rdo: 1.6 },
  alpine_kit_color: { srgb: true, rdo: 1.2 },
  alpine_crowd: { srgb: true, rdo: 1.0 },
};
const MESHES = [
  ...['a', 'b', 'c', 'd'].flatMap((k) => [`fir_${k}`, `fir_${k}_mid`]),
  ...['a', 'b', 'c', 'd'].flatMap((k) => [`rock_${k}`, `rock_${k}_lod`]),
  'boulder_a', 'boulder_b', 'boulder_c',
  'cabin', 'cabin_glow', 'cabin_far', 'lift_tower', 'gondola', 'banner', 'gate', 'arch', 'balloon',
  'groomer', 'ski_rack', 'snowman', 'trail_sign', 'feather_flags', 'race_gate_red', 'race_gate_blue', 'marker_pole', 'felled_log', 'start_hut', 'ice_hut', 'grandstand',
];

// ------------------------------------------------------------------ textures (one worker each)
async function encodeTexture(cli, file, opt) {
  const req = createRequire(path.join(cli, 'package.json'));
  const sharp = req('sharp');
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // StowKit stores rows bottom up, so uv 0,0 is the bottom left as three.js expects
  const px = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) px.set(data.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4);
  const { NodeBasisEncoder } = await import(pathToFileURL(path.join(cli, 'dist/encoders/basis-encoder.js')).href);
  const b = new NodeBasisEncoder(path.join(cli, 'wasm'));
  await b.initialize();
  const e = new b.basis.BasisEncoder();
  e.setSliceSourceImage(0, px, width, height, false);
  e.setCreateKTX2File(true);
  e.setKTX2UASTCSupercompression(true);
  if (e.setKTX2AndBasisSRGBTransferFunc) e.setKTX2AndBasisSRGBTransferFunc(!!opt.srgb);
  e.setPerceptual(!!opt.srgb);
  e.setMipGen(true);
  e.setMipSRGB(!!opt.srgb);
  e.setMipWrapping(!!opt.wrap);
  e.setUASTC(true);
  e.setCheckForAlpha(true);
  e.setPackUASTCFlags(3);
  if (opt.rdo) {
    e.setRDOUASTC(true);
    e.setRDOUASTCQualityScalar(opt.rdo);
    e.setRDOUASTCDictSize(16384);
  }
  const out = new Uint8Array(width * height * 4 + 1048576);
  const n = e.encode(out);
  e.delete();
  if (!n) throw new Error(`Encoding ${file} failed`);
  return { data: out.slice(0, n), width, height };
}

if (!isMainThread) {
  const { cli, file, opt } = workerData;
  parentPort.postMessage(await encodeTexture(cli, file, opt));
  process.exit(0);
}
const inWorker = (cli, file, opt) =>
  new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { cli, file, opt } });
    w.once('message', ok);
    w.once('error', no);
  });

// ------------------------------------------------------------------ meshes
function readGlb(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + n).toString());
  const bin = b.subarray(20 + n + 8);
  const get = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType];
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new T(bin.buffer.slice(at, at + a.count * size * T.BYTES_PER_ELEMENT));
  };
  const p = j.meshes[0].primitives[0];
  return { pos: get(p.attributes.POSITION), nrm: get(p.attributes.NORMAL), uv: get(p.attributes.TEXCOORD_0), col: get(p.attributes.COLOR_0), idx: new Uint32Array(get(p.indices)) };
}

const toSrgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);

function encodeMesh(draco, g) {
  const n = g.pos.length / 3;
  const enc = new draco.Encoder(), mesh = new draco.Mesh(), mb = new draco.MeshBuilder();
  const uv = new Float32Array(g.uv);
  for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];
  // three's DRACOLoader takes COLOR for sRGB and converts it. Undo that here so the shader gets the numbers in the GLB.
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) col[i * 3 + k] = toSrgb(g.col[i * 4 + k] / 255);
  mb.AddFacesToMesh(mesh, g.idx.length / 3, g.idx);
  mb.AddFloatAttributeToMesh(mesh, draco.POSITION, n, 3, g.pos);
  mb.AddFloatAttributeToMesh(mesh, draco.NORMAL, n, 3, g.nrm);
  mb.AddFloatAttributeToMesh(mesh, draco.TEX_COORD, n, 2, uv);
  mb.AddFloatAttributeToMesh(mesh, draco.COLOR, n, 3, col);
  enc.SetEncodingMethod(draco.MESH_SEQUENTIAL_ENCODING);
  enc.SetSpeedOptions(0, 0);
  enc.SetAttributeQuantization(draco.POSITION, 14);
  enc.SetAttributeQuantization(draco.NORMAL, 10);
  enc.SetAttributeQuantization(draco.TEX_COORD, 13);
  enc.SetAttributeQuantization(draco.COLOR, 10);
  const buf = new draco.DracoInt8Array();
  const len = enc.EncodeMeshToDracoBuffer(mesh, buf);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = buf.GetValue(i) & 255;
  for (const o of [buf, mesh, mb, enc]) draco.destroy(o);
  return out;
}

// ------------------------------------------------------------------ the pack
const cli = findCli();
const mod = (p) => import(pathToFileURL(path.join(cli, p)).href);
const { StowPacker } = await mod('dist/format/packer.js');
const { serializeTextureMetadata, serializeMeshMetadata } = await mod('dist/format/metadata.js');
const { AssetType, TextureChannelFormat, TextureFilterMode } = await mod('dist/core/types.js');
const draco3d = createRequire(path.join(cli, 'package.json'))('draco3d');
const draco = await draco3d.createEncoderModule({});

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const cacheDir = path.join(process.env.ALPINE_SCRATCH ?? path.join(os.tmpdir(), 'alpine-bake'), 'ktx2');
fs.mkdirSync(cacheDir, { recursive: true });
const packer = new StowPacker();
const report = [];

const names = Object.keys(TEXTURES).filter((n) => fs.existsSync(path.join(assets, n + '.png')) && (!only || only.includes(n)));
const jobs = names.map(async (name) => {
  const file = path.join(assets, name + '.png'), opt = TEXTURES[name];
  // encoding is slow, so keep the result until the picture or the settings change
  const { createHash } = await import('node:crypto');
  const key = createHash('sha1').update(fs.readFileSync(file)).update(JSON.stringify(opt)).update('3').digest('hex').slice(0, 16);
  const hit = path.join(cacheDir, `${name}-${key}`);
  if (fs.existsSync(hit + '.ktx2')) return { name, ...JSON.parse(fs.readFileSync(hit + '.json')), data: new Uint8Array(fs.readFileSync(hit + '.ktx2')) };
  const r = await inWorker(cli, file, opt);
  fs.writeFileSync(hit + '.ktx2', r.data);
  fs.writeFileSync(hit + '.json', JSON.stringify({ width: r.width, height: r.height }));
  return { name, ...r };
});
for (const t of await Promise.all(jobs)) {
  packer.addAsset(t.name, AssetType.Texture2D, t.data, serializeTextureMetadata({
    width: t.width, height: t.height, channels: 4, channelFormat: TextureChannelFormat.RGBA, stringId: t.name, filtering: TextureFilterMode.Linear,
  }), []);
  report.push([t.name, `${t.width}x${t.height}`, t.data.length]);
}
for (const name of MESHES) {
  const file = path.join(assets, name + '.glb');
  if (!fs.existsSync(file) || (only && !only.includes(name))) continue;
  const g = readGlb(file), data = encodeMesh(draco, g);
  const lo = [0, 1, 2].map((k) => g.pos.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), Infinity));
  const hi = [0, 1, 2].map((k) => g.pos.reduce((m, v, i) => (i % 3 === k ? Math.max(m, v) : m), -Infinity));
  packer.addAsset(name, AssetType.StaticMesh, data, serializeMeshMetadata({
    meshGeometryCount: 1, materialCount: 1, nodeCount: 1, stringId: name,
    geometries: [{ vertexCount: g.pos.length / 3, indexCount: g.idx.length, hasNormals: 1, hasUvs: 1, compressedBufferOffset: 0, compressedBufferSize: data.length, materialIndex: 0, positionMin: lo, positionMax: hi }],
    materials: [{ name: 'default', schemaId: '', propertyCount: 0, properties: [] }],
    nodes: [{ name, parentIndex: -1, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], meshCount: 1, firstMeshIndex: 0 }],
    meshIndices: [0],
  }), []);
  report.push([name, `${g.idx.length / 3} tris`, data.length]);
}
const out = packer.build();
fs.writeFileSync(path.join(root, 'public/cdn-assets/alpine.stow'), out);
for (const [n, what, size] of report) console.log(n.padEnd(22), what.padStart(10), (size / 1024).toFixed(1).padStart(8), 'KB');
console.log(`alpine.stow: ${report.length} assets, ${(out.length / 1048576).toFixed(2)} MB`);
