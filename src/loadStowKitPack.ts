import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { bootTo } from './boot';
import { StowKitLoader, AssetMemoryCache, type StowKitPack } from '@series-inc/stowkit-three-loader';

const STOWKIT_CONFIG = {
  basisPath: './stowkit/basis/',
  dracoPath: './stowkit/draco/',
  wasmPath: './stowkit/stowkit_reader.wasm',
} as const;

const packCache = new Map<string, StowKitPack>();

/** A short name for exactly these bytes. */
function fingerprint(buffer: ArrayBuffer): string {
  const words = new Uint32Array(buffer, 0, buffer.byteLength >> 2);
  let h = 2166136261;
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i]!, 16777619);
  return `${buffer.byteLength.toString(36)}-${(h >>> 0).toString(36)}`;
}

export async function loadStowKitPack(packName: string): Promise<StowKitPack> {
  const cached = packCache.get(packName);
  if (cached) return cached;

  if (import.meta.env.DEV) {
    await AssetMemoryCache.clear();
  }

  const blob = await RundotGameAPI.cdn.fetchAsset(`${packName}.stow`);
  const arrayBuffer = await blob.arrayBuffer();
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
