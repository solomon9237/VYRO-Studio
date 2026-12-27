import type { Filmstrip } from '../engine/media/filmstrip.ts';
import { finished, openDb, settle } from './db.ts';
import { asFile, storeFiles } from './storedFile.ts';
import type { Stored } from './storedFile.ts';

export interface MediaRecord {
  id: string;
  file: Blob;
  thumbnail: Blob | null;
  addedAt: number;
}

type StoredRecord = Omit<MediaRecord, 'file' | 'thumbnail'> & { file: Stored; thumbnail: Stored | null };

const DAY_MS = 86_400_000;

export async function saveMedia(record: MediaRecord): Promise<void> {
  await storeFiles([record], async ([stored]) => {
    const transaction = (await openDb()).transaction('media', 'readwrite');
    transaction.objectStore('media').put(stored);
    await finished(transaction);
  });
}

export async function loadMedia(ids: string[]): Promise<MediaRecord[]> {
  const store = (await openDb()).transaction('media').objectStore('media');
  const records = await Promise.all(ids.map((id) => settle<StoredRecord | undefined>(store.get(id))));
  return records
    .filter((record) => record !== undefined)
    .map((record) => ({ ...record, file: asFile(record.file), thumbnail: record.thumbnail && asFile(record.thumbnail) }));
}

export async function saveWaveform(id: string, peaks: Uint8Array): Promise<void> {
  const transaction = (await openDb()).transaction('waveforms', 'readwrite');
  transaction.objectStore('waveforms').put(peaks, id);
  await finished(transaction);
}

export async function loadWaveform(id: string): Promise<Uint8Array | null> {
  const store = (await openDb()).transaction('waveforms').objectStore('waveforms');
  return (await settle<Uint8Array | undefined>(store.get(id))) ?? null;
}

/** Kept beside the waveform, as both are drawn on clips and made again if lost. */
export const filmstripKey = (id: string): string => `${id}/filmstrip`;

export async function saveFilmstrip(id: string, { image, count, step }: Filmstrip<Blob>): Promise<void> {
  // Plain data, because Safari's private windows cannot store files.
  const stored = { image: { type: image.type, data: await image.arrayBuffer() }, count, step };
  const transaction = (await openDb()).transaction('waveforms', 'readwrite');
  transaction.objectStore('waveforms').put(stored, filmstripKey(id));
  await finished(transaction);
}

export async function loadFilmstrip(id: string): Promise<Filmstrip<Blob> | null> {
  const store = (await openDb()).transaction('waveforms').objectStore('waveforms');
  const stored = await settle<Filmstrip<Stored> | undefined>(store.get(filmstripKey(id)));
  return stored ? { ...stored, image: asFile(stored.image) } : null;
}

/**
 * Frees files that no saved project uses. Deleting from the library only edits the
 * project, so undo can bring a file back. Files under a day old are kept in case
 * another tab has just imported them and not saved its project yet.
 */
export async function clearUnusedMedia(): Promise<void> {
  const transaction = (await openDb()).transaction(['projects', 'media', 'waveforms'], 'readwrite');
  const media = transaction.objectStore('media');
  // Read without validation: a project this version cannot open still owns its files.
  const projects = await settle<{ media?: { id: string }[] }[]>(transaction.objectStore('projects').getAll());
  const used = new Set(projects.flatMap((project) => (Array.isArray(project.media) ? project.media.map((asset) => asset.id) : [])));
  const cursorRequest = media.openCursor();
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) return;
    const record = cursor.value as MediaRecord;
    if (!used.has(record.id) && Date.now() - record.addedAt > DAY_MS) {
      cursor.delete();
      transaction.objectStore('waveforms').delete(record.id);
      transaction.objectStore('waveforms').delete(filmstripKey(record.id));
    }
    cursor.continue();
  };
  await finished(transaction);
}
