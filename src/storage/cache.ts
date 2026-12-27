import { finished, openDb } from './db.ts';

/** Things kept only to save time: the speech model, and the pictures and sound waves drawn on clips. */
const MODEL_CACHE = 'transformers-cache';

const sizeOf = (value: unknown): number => {
  if (ArrayBuffer.isView(value)) return value.byteLength;
  const image = (value as { image?: { data?: ArrayBuffer } } | null)?.image;
  return image?.data?.byteLength ?? 0;
};

async function modelBytes(): Promise<number> {
  if (typeof caches === 'undefined' || !(await caches.has(MODEL_CACHE))) return 0;
  const cache = await caches.open(MODEL_CACHE);
  let total = 0;
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (response) total += Number(response.headers.get('content-length')) || (await response.blob()).size;
  }
  return total;
}

async function drawingBytes(): Promise<number> {
  const store = (await openDb()).transaction('waveforms').objectStore('waveforms');
  return new Promise((resolve, reject) => {
    let total = 0;
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(total);
      total += sizeOf(cursor.value);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

export async function cacheSize(): Promise<{ model: number; drawings: number }> {
  const [model, drawings] = await Promise.all([modelBytes().catch(() => 0), drawingBytes().catch(() => 0)]);
  return { model, drawings };
}

/** Never touches projects or their files. Everything removed is made or downloaded again when needed. */
export async function clearCache(): Promise<void> {
  if (typeof caches !== 'undefined') await caches.delete(MODEL_CACHE);
  const transaction = (await openDb()).transaction('waveforms', 'readwrite');
  transaction.objectStore('waveforms').clear();
  await finished(transaction);
}
