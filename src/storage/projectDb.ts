import { parseProject } from '../core/project.ts';
import type { Project } from '../types/project.ts';

const DB_NAME = 'vyro-studio';
const DB_VERSION = 1;
const PROJECTS = 'projects';

let connection: Promise<IDBDatabase> | null = null;

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(PROJECTS, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
    };
    request.onsuccess = () => {
      // Let another tab upgrade the database instead of blocking it.
      request.result.onversionchange = () => {
        request.result.close();
        connection = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    connection = null;
    throw error;
  });
  return connection;
}

export async function saveProject(project: Project): Promise<void> {
  const db = await open();
  const transaction = db.transaction(PROJECTS, 'readwrite');
  transaction.objectStore(PROJECTS).put(project);
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Newest first; damaged entries are skipped, not deleted. */
export async function loadLatestProject(): Promise<Project | null> {
  const db = await open();
  const all: unknown[] = await settle(db.transaction(PROJECTS).objectStore(PROJECTS).index('updatedAt').getAll());
  for (const entry of all.toReversed()) {
    const project = parseProject(entry);
    if (project) return project;
  }
  return null;
}
