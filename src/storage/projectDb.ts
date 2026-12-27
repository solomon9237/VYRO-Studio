import type { BackupFile } from '../core/backup.ts';
import { parseProject } from '../core/project.ts';
import type { Project } from '../types/project.ts';
import { filmstripKey } from './mediaDb.ts';
import { finished, openDb, settle } from './db.ts';
import { asFile, storeFiles } from './storedFile.ts';
import type { Stored } from './storedFile.ts';

/** One entry on the projects screen. */
export interface SavedProject {
  id: string;
  name: string;
  updatedAt: number;
  /** Null when it is damaged or comes from a newer version of the app. */
  project: Project | null;
  cover: Blob | null;
}

export async function saveProject(project: Project): Promise<void> {
  const transaction = (await openDb()).transaction('projects', 'readwrite');
  transaction.objectStore('projects').put(project);
  await finished(transaction);
}

export async function saveCover(id: string, cover: Blob): Promise<void> {
  await storeFiles([{ file: cover, thumbnail: null }], async ([stored]) => {
    const transaction = (await openDb()).transaction('covers', 'readwrite');
    transaction.objectStore('covers').put(stored?.file, id);
    await finished(transaction);
  });
}

/** Newest first. */
export async function listProjects(): Promise<SavedProject[]> {
  const transaction = (await openDb()).transaction(['projects', 'covers']);
  const covers = transaction.objectStore('covers');
  const saved = await settle<Record<string, unknown>[]>(transaction.objectStore('projects').getAll());
  const pictures = await Promise.all(saved.map((entry) => settle<Stored | undefined>(covers.get(String(entry.id)))));
  return saved
    .map((entry, i) => ({
      id: String(entry.id),
      name: typeof entry.name === 'string' ? entry.name : 'Unknown project',
      updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
      project: parseProject(entry),
      cover: pictures[i] ? asFile(pictures[i]) : null,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadProject(id: string): Promise<Project | null> {
  const store = (await openDb()).transaction('projects').objectStore('projects');
  return parseProject(await settle<unknown>(store.get(id)));
}

/** Copies a project. Both use the same stored files, so a copy takes almost no space. */
export async function copyProject(id: string, copy: Project): Promise<void> {
  const transaction = (await openDb()).transaction(['projects', 'covers'], 'readwrite');
  const cover = await settle<Stored | undefined>(transaction.objectStore('covers').get(id));
  transaction.objectStore('projects').put(copy);
  if (cover) transaction.objectStore('covers').put(cover, copy.id);
  await finished(transaction);
}

const mediaIds = (project: { media?: unknown } | undefined): string[] =>
  Array.isArray(project?.media) ? project.media.map((asset: { id: string }) => asset.id) : [];

/** Deletes a project, and those of its files that no other project uses. */
export async function deleteProject(id: string): Promise<void> {
  const transaction = (await openDb()).transaction(['projects', 'covers', 'media', 'waveforms'], 'readwrite');
  const projects = transaction.objectStore('projects');
  // Read without validation: a project this version cannot open still owns its files.
  const all = await settle<{ id: string; media?: unknown }[]>(projects.getAll());
  const used = new Set(all.filter((project) => project.id !== id).flatMap(mediaIds));
  for (const mediaId of mediaIds(all.find((project) => project.id === id))) {
    if (used.has(mediaId)) continue;
    transaction.objectStore('media').delete(mediaId);
    transaction.objectStore('waveforms').delete(mediaId);
    transaction.objectStore('waveforms').delete(filmstripKey(mediaId));
  }
  projects.delete(id);
  transaction.objectStore('covers').delete(id);
  await finished(transaction);
}

/** Stores a restored project with all its files, or nothing at all if they do not fit. */
export async function addRestored(project: Project, files: BackupFile[]): Promise<void> {
  await storeFiles(files, async (stored) => {
    const transaction = (await openDb()).transaction(['projects', 'media'], 'readwrite');
    for (const file of stored) transaction.objectStore('media').put({ ...file, addedAt: Date.now() });
    transaction.objectStore('projects').put(project);
    await finished(transaction);
  });
}
