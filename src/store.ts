import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/** Keys whose saved value has been seen this session. */
const seen = new Set<string>();

/** What is saved under a key, null for nothing. Rejects if the storage will not answer, which is not the same thing. */
export async function recall(key: string): Promise<string | null> {
  for (const wait of [1000, 3000, 0]) {
    try {
      const raw = await RundotGameAPI.appStorage.getItem(key);
      seen.add(key);
      return raw;
    } catch (err) {
      if (!wait) throw err;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return null;
}

/** Save, unless that could wipe out something that was never read. True once it is stored. */
export async function keep(key: string, value: string): Promise<boolean> {
  try {
    if (!seen.has(key) && (await recall(key)) !== null) return false;
    await RundotGameAPI.appStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`Not saved: ${key}`, err);
    return false;
  }
}
