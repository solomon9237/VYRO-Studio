import { parseProject } from '../core/project.ts';
import type { Project } from '../types/project.ts';
import { finished, openDb, settle } from './db.ts';

export async function saveProject(project: Project): Promise<void> {
  const transaction = (await openDb()).transaction('projects', 'readwrite');
  transaction.objectStore('projects').put(project);
  await finished(transaction);
}

/** Newest first; damaged entries are skipped, not deleted. */
export async function loadLatestProject(): Promise<Project | null> {
  const db = await openDb();
  const all: unknown[] = await settle(db.transaction('projects').objectStore('projects').index('updatedAt').getAll());
  for (const entry of all.toReversed()) {
    const project = parseProject(entry);
    if (project) return project;
  }
  return null;
}
