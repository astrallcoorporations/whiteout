import { fetchBig } from './asset';
import { bootTo } from './boot';
import { StowKitLoader, AssetMemoryCache, type StowKitPack } from '@series-inc/stowkit-three-loader';

const STOWKIT_CONFIG = {
  basisPath: './stowkit/basis/',
  dracoPath: './stowkit/draco/',
  wasmPath: './stowkit/stowkit_reader.wasm',
} as const;

const packCache = new Map<string, StowKitPack>();
/** Packs on their way. Everyone who asks in the meantime waits for the same one. */
const coming = new Map<string, Promise<StowKitPack>>();
const TRIES = 4;

/** A short name for exactly these bytes. */
function fingerprint(buffer: ArrayBuffer): string {
  const words = new Uint32Array(buffer, 0, buffer.byteLength >> 2);
  let h = 2166136261;
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i]!, 16777619);
  return `${buffer.byteLength.toString(36)}-${(h >>> 0).toString(36)}`;
}

export function loadStowKitPack(packName: string): Promise<StowKitPack> {
  const cached = packCache.get(packName);
  if (cached) return Promise.resolve(cached);
  let pack = coming.get(packName);
  if (!pack) {
    pack = keepTrying(packName).finally(() => coming.delete(packName));
    coming.set(packName, pack);
  }
  return pack;
}

/** A dropped connection should not leave anyone with the stand-in models for the whole visit. */
async function keepTrying(packName: string): Promise<StowKitPack> {
  for (let i = 1; ; i++) {
    try {
      return await load(packName);
    } catch (err) {
      if (i >= TRIES) throw err;
      console.warn('Art pack failed, trying again', err);
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function load(packName: string): Promise<StowKitPack> {
  const file = fetchBig(`${packName}.stow`);
  file.catch(() => undefined);
  // The skier is who you see first, so the rest is unpacked after them.
  if (packName !== 'skier') await loadStowKitPack('skier').catch(() => undefined);
  if (import.meta.env.DEV) {
    await AssetMemoryCache.clear();
  }

  const arrayBuffer = await (await file).arrayBuffer();
  bootTo(0.8);

  // Decoded art is kept on the player's device under this name. Tie it to the contents of the pack, or anyone
  // who has played before would go on seeing the art from their first visit.
  const cacheKey = import.meta.env.DEV
    ? `${packName}.stow::${arrayBuffer.byteLength}::${Date.now()}`
    : `${packName}.stow::${fingerprint(arrayBuffer)}`;

  const pack = await StowKitLoader.loadFromMemory(arrayBuffer, STOWKIT_CONFIG, cacheKey);
  packCache.set(packName, pack);
  return pack;
}

export function disposeStowKitPack(packName: string): void {
  const pack = packCache.get(packName);
  if (pack) {
    pack.dispose();
    packCache.delete(packName);
  }
}
