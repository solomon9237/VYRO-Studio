import { readBackup, writeBackup } from '../core/backup.ts';
import { createId, createProject } from '../core/project.ts';
import { renderCover } from '../engine/compositor.ts';
import { pictureFor } from '../engine/media/mediaEngine.ts';
import { pause, playback, seek } from '../engine/playback.ts';
import { actions, editor, getProject } from '../store/editor.ts';
import { closeFiles, library, restoreFiles } from '../store/library.ts';
import { ui } from '../store/ui.ts';
import type { CanvasSettings, Project } from '../types/project.ts';
import { loadMedia } from './mediaDb.ts';
import { addRestored, copyProject, deleteProject, listProjects, loadProject, saveCover, saveProject } from './projectDb.ts';
import { lockProject, unlockProject } from './projectLock.ts';

/** Decides which project is open, and keeps it saved. */
const DELAY_MS = 800;
const COVER_EVERY_MS = 15_000;

let timer = 0;
/** The project as it was last stored. An open project that differs has unsaved work. */
let lastSaved: Project | null = null;
let coverAt = 0;

const isDirty = (): boolean => lastSaved !== null && getProject() !== lastSaved;

/** Made from whatever the preview shows, so it costs nothing extra to decode. */
async function updateCover(): Promise<void> {
  coverAt = Date.now();
  const project = getProject();
  const cover = await renderCover(project, playback.get().tick, pictureFor);
  if (cover) await saveCover(project.id, cover);
}

export async function saveNow(): Promise<void> {
  clearTimeout(timer);
  const project = getProject();
  ui.set({ saveStatus: 'saving' });
  try {
    await saveProject({ ...project, updatedAt: Date.now() });
    // Another project may have been opened while this one was being stored.
    if (getProject().id !== project.id) return;
    lastSaved = project;
    // An edit made while saving keeps its own pending save.
    ui.set({ saveStatus: getProject() === project ? 'saved' : 'unsaved' });
    if (Date.now() - coverAt > COVER_EVERY_MS) void updateCover().catch(() => undefined);
  } catch (error) {
    console.error('Project could not be saved', error);
    ui.set({ saveStatus: 'failed' });
  }
}

const EDITING = 'vyro-editing';

/** Which project this tab is editing. A refresh returns to it, and a new visit starts at home. */
function remember(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(EDITING, id);
    else sessionStorage.removeItem(EDITING);
  } catch {
    // Storage can be blocked. A refresh then goes home instead.
  }
}

function remembered(): string | null {
  try {
    return sessionStorage.getItem(EDITING);
  } catch {
    return null;
  }
}

/** Puts a project on screen. The caller must already hold its lock. */
async function show(project: Project): Promise<void> {
  clearTimeout(timer);
  seek(0);
  closeFiles();
  lastSaved = project;
  coverAt = 0;
  actions.load(project);
  await restoreFiles();
  remember(project.id);
  ui.set({ view: 'editor', saveStatus: 'saved', sheet: null, dialog: null, homeSheet: null, exportKind: 'video', hasProject: true });
}

/** Saves the project on screen before anything replaces it. False when that failed. */
async function settleCurrent(): Promise<boolean> {
  if (isDirty()) await saveNow();
  return !isDirty();
}

const UNSAVED = 'Your open project could not be saved, so it was kept open. Free some space on this device and try again.';
const ELSEWHERE = 'This project is open in another tab. Close it there first.';

export async function openProject(id: string): Promise<void> {
  if (id === getProject().id && ui.get().hasProject) {
    remember(id);
    return ui.set({ view: 'editor' });
  }
  if (!(await settleCurrent())) throw new Error(UNSAVED);
  if (!(await lockProject(id))) throw new Error(ELSEWHERE);
  const project = await loadProject(id);
  if (!project) throw new Error('This project could not be opened. It may be damaged, or made by a newer version of VYRO Studio.');
  await show(project);
}

export async function startProject(canvas?: Pick<CanvasSettings, 'aspect' | 'width' | 'height'>): Promise<void> {
  if (!(await settleCurrent())) throw new Error(UNSAVED);
  const blank = createProject();
  const project = canvas ? { ...blank, canvas: { ...blank.canvas, ...canvas } } : blank;
  await saveProject(project);
  await lockProject(project.id);
  await show(project);
}

export async function showHome(homeTab: 'edit' | 'me' = 'edit'): Promise<void> {
  if (ui.get().view === 'home') return ui.set({ homeTab, dialog: null });
  pause();
  await settleCurrent();
  remember(null);
  await updateCover().catch(() => undefined);
  ui.set({ view: 'home', homeTab, sheet: null, dialog: null });
}

/** Renames any saved project, including the one that is open. */
export async function renameProject(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  if (id === getProject().id) {
    actions.rename(trimmed);
    if (isDirty()) await saveNow();
    return;
  }
  const project = await loadProject(id);
  if (project) await saveProject({ ...project, name: trimmed });
}

export async function duplicateProject(id: string): Promise<void> {
  if (id === getProject().id) await settleCurrent();
  const project = await loadProject(id);
  if (!project) return;
  const now = Date.now();
  await copyProject(id, { ...project, id: createId(), name: `${project.name} copy`, createdAt: now, updatedAt: now });
}

export async function removeProject(id: string): Promise<void> {
  if (id === getProject().id) {
    clearTimeout(timer);
    closeFiles();
    // Leaves nothing behind that a late save could bring back.
    const blank = createProject();
    lastSaved = blank;
    actions.load(blank);
    ui.set({ hasProject: false });
    unlockProject();
  }
  await deleteProject(id);
}

/** One file with the project and everything in it. `missing` counts files that are no longer on this device. */
export async function backUpProject(id: string): Promise<{ backup: Blob; name: string; missing: number }> {
  if (id === getProject().id) await settleCurrent();
  const project = await loadProject(id);
  if (!project) throw new Error('This project could not be read.');
  const stored = await loadMedia(project.media.map((asset) => asset.id));
  const found = new Set(stored.map((record) => record.id));
  // Files the browser refused to store are still open in this tab, so take them from there.
  const { files } = library.get();
  for (const { id: mediaId } of project.media) {
    const open = id === getProject().id ? files[mediaId] : undefined;
    if (found.has(mediaId) || !open) continue;
    const [file, thumbnail] = await Promise.all([open.url, open.thumbnailUrl].map(async (url) => (url ? (await fetch(url)).blob() : null)));
    if (file) stored.push({ id: mediaId, file, thumbnail: thumbnail ?? null, addedAt: 0 });
  }
  const backup = writeBackup(project, stored.map(({ id: mediaId, file, thumbnail }) => ({ id: mediaId, file, thumbnail })));
  return { backup, name: project.name, missing: project.media.length - stored.length };
}

/** Adds the project in a backup beside the others, never over one. */
export async function restoreBackup(backup: Blob): Promise<void> {
  const { project, files } = await readBackup(backup);
  const saved = await listProjects();
  const exists = saved.some((other) => other.id === project.id);
  const restored = exists ? { ...project, id: createId(), name: `${project.name} (restored)` } : project;
  try {
    await addRestored({ ...restored, updatedAt: Date.now() }, files);
  } catch (error) {
    console.error('Backup could not be stored', error);
    throw new Error('There is not enough browser storage for this backup. Free some space on this device and try again.');
  }
}

/** Opens the project used last, then saves shortly after each edit. */
export async function startSession(): Promise<void> {
  lastSaved = getProject();
  const id = remembered();
  try {
    const project = id && (await lockProject(id)) ? await loadProject(id) : null;
    if (project) await show(project);
  } catch (error) {
    // The home screen explains what is wrong with storage.
    console.error('The last project could not be reopened', error);
  }

  let seen = getProject();
  editor.subscribe(() => {
    const project = getProject();
    if (project === seen) return;
    seen = project;
    if (project === lastSaved) return;
    clearTimeout(timer);
    ui.set({ saveStatus: 'unsaved' });
    timer = window.setTimeout(saveNow, DELAY_MS);
  });

  // Leaving the page must not lose the last second of work.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && isDirty()) void saveNow();
  });
  addEventListener('pagehide', () => { if (isDirty()) void saveNow(); });
}
