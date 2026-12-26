import { actions, editor, getProject } from '../store/editor.ts';
import { restoreFiles } from '../store/library.ts';
import { ui } from '../store/ui.ts';
import type { Project } from '../types/project.ts';
import { loadLatestProject, saveProject } from './projectDb.ts';

const DELAY_MS = 800;
let timer = 0;
let lastSaved: Project | null = null;

export async function saveNow(): Promise<void> {
  clearTimeout(timer);
  const project = getProject();
  ui.set({ saveStatus: 'saving' });
  try {
    await saveProject({ ...project, updatedAt: Date.now() });
    lastSaved = project;
    // An edit made while saving keeps its own pending save.
    ui.set({ saveStatus: getProject() === project ? 'saved' : 'unsaved' });
  } catch (error) {
    console.error('Project could not be saved', error);
    ui.set({ saveStatus: 'failed' });
  }
}

/** Restores the last project, then saves shortly after each edit. */
export async function startAutosave(): Promise<void> {
  try {
    const project = await loadLatestProject();
    if (project) actions.load(project);
    await restoreFiles();
  } catch (error) {
    console.error('Saved projects could not be read', error);
    ui.set({ saveStatus: 'failed' });
  }
  lastSaved = getProject();

  let seen = getProject();
  editor.subscribe(() => {
    const project = getProject();
    if (project === seen) return;
    seen = project;
    clearTimeout(timer);
    ui.set({ saveStatus: 'unsaved' });
    timer = window.setTimeout(saveNow, DELAY_MS);
  });

  // Leaving the page must not lose the last second of work.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && getProject() !== lastSaved) void saveNow();
  });
}
