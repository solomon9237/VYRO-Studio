import { findAsset } from '../core/operations.ts';
import { createId } from '../core/project.ts';
import { floorToFrame, TICKS_PER_SECOND, toSeconds } from '../core/time.ts';
import { makeFilmstrip } from '../engine/media/filmstrip.ts';
import type { Filmstrip } from '../engine/media/filmstrip.ts';
import { markBusy, whenIdle } from '../engine/idle.ts';
import { measurePeaks } from '../engine/audio/peaks.ts';
import { kindOf, probeFile } from '../engine/media/probe.ts';
import type { Probe } from '../engine/media/probe.ts';
import { clearUnusedMedia, loadFilmstrip, loadMedia, loadWaveform, saveFilmstrip, saveMedia, saveWaveform } from '../storage/mediaDb.ts';
import type { MediaAsset } from '../types/project.ts';
import { createStore } from './createStore.ts';
import { actions, getProject } from './editor.ts';

/** An opened file. An asset without one is missing from this device and must be found again. */
export interface OpenFile {
  url: string;
  thumbnailUrl: string | null;
  /** `session` means the browser refused to keep a copy, so it is gone after a refresh. */
  copy: 'saving' | 'saved' | 'session';
}

interface LibraryState {
  files: Record<string, OpenFile>;
  /** Names of files being read now. */
  importing: string[];
  /** Loudness over time, for drawing waveforms. Missing until measured. */
  peaks: Record<string, Uint8Array>;
  /** Pictures along each video, for drawing on its clips. Missing until made. */
  strips: Record<string, Filmstrip>;
  problems: { id: string; file: string; message: string }[];
}

export const library = createStore<LibraryState>({ files: {}, importing: [], peaks: {}, strips: {}, problems: [] });

function setFile(id: string, file: OpenFile): void {
  library.set({ files: { ...library.get().files, [id]: file } });
}

function report(file: string, message: string): void {
  library.set({ problems: [...library.get().problems, { id: createId(), file, message }] });
}

export const dismissProblems = (): void => library.set({ problems: [] });

/** Whole ticks, rounded down so a clip never asks for a moment past the end of its file. */
const facts = (file: File, probe: Probe) => ({
  size: file.size,
  duration: floorToFrame(probe.duration * TICKS_PER_SECOND, 60),
  width: probe.width,
  height: probe.height,
});

/** The file is usable straight away. Keeping a copy for next time continues in the background. */
async function open(id: string, file: File, url: string, thumbnail: Blob | null): Promise<void> {
  const home = getProject().id;
  const previous = library.get().files[id];
  const opened = { url, thumbnailUrl: thumbnail && URL.createObjectURL(thumbnail) };
  setFile(id, { ...opened, copy: 'saving' });
  if (previous) release(previous);
  if (kindOf(file) === 'video') queueFilmstrip(id, url, true);
  if (kindOf(file) !== 'image') queueWaveform(id, file, true);
  try {
    await saveMedia({ id, file, thumbnail, addedAt: Date.now() });
    // The copy is kept even if the user has moved to another project meanwhile.
    if (getProject().id === home) setFile(id, { ...opened, copy: 'saved' });
  } catch (error) {
    console.error('File could not be stored', error);
    if (getProject().id !== home) return;
    setFile(id, { ...opened, copy: 'session' });
    report(file.name, 'There was not enough browser storage to keep a copy. You can edit with it now, but you will need to choose it again after a refresh.');
  }
}

let measuring: Promise<void> = Promise.resolve();

function queueFilmstrip(id: string, url: string, isNew: boolean): void {
  const isWanted = () => library.get().files[id]?.url === url;
  measuring = measuring.then(async () => {
    const asset = findAsset(getProject(), id);
    if (!asset || !isWanted()) return;
    // Without a strip, clips show the file's single picture instead.
    let strip = isNew ? null : await loadFilmstrip(id).catch(() => null);
    if (!strip) {
      strip = await makeFilmstrip(url, toSeconds(asset.duration), isWanted).catch(() => null);
      if (strip) await saveFilmstrip(id, strip).catch(() => undefined);
    }
    if (strip && isWanted()) library.set({ strips: { ...library.get().strips, [id]: { ...strip, image: URL.createObjectURL(strip.image) } } });
  });
}

/** One at a time in the background, because decoding sound needs a lot of memory. */
function queueWaveform(id: string, file: Blob, isNew: boolean): void {
  measuring = measuring.then(async () => {
    if (!library.get().files[id]) return;
    try {
      let peaks = isNew ? null : await loadWaveform(id);
      if (!peaks) {
        await whenIdle();
        peaks = await measurePeaks(file);
        if (!peaks) return;
        await saveWaveform(id, peaks).catch(() => undefined);
      }
      if (library.get().files[id]) library.set({ peaks: { ...library.get().peaks, [id]: peaks } });
    } catch {
      // Some files play but cannot be measured. They simply have no waveform.
    }
  });
}

function release(file: OpenFile): void {
  URL.revokeObjectURL(file.url);
  if (file.thumbnailUrl) URL.revokeObjectURL(file.thumbnailUrl);
}

async function withProbe(file: File, use: (probe: Probe, url: string, file: File) => void): Promise<void> {
  const home = getProject().id;
  library.set({ importing: [...library.get().importing, file.name] });
  // Keeps timeline pictures from being made meanwhile. Phones cannot open many videos at once.
  markBusy();
  const busy = setInterval(markBusy, 500);
  try {
    const { probe, url, file: opened } = await probeFile(file);
    // Opening another project while a file is being read cancels the import.
    if (getProject().id !== home) return URL.revokeObjectURL(url);
    try {
      use(probe, url, opened);
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  } catch (error) {
    report(file.name, error instanceof Error ? error.message : 'This file could not be opened.');
  } finally {
    clearInterval(busy);
    const importing = [...library.get().importing];
    importing.splice(importing.indexOf(file.name), 1);
    library.set({ importing });
  }
}

/**
 * One at a time: phones run out of video decoders when several files open together.
 * `onReady` receives each file's id as soon as it can be used. When it is given, a file
 * that is already in the library is used again instead of being reported.
 */
export async function importFiles(list: Iterable<File>, onReady?: (id: string) => void): Promise<void> {
  const files = [...list];
  if (files.length === 0) return;
  dismissProblems();
  // Asks the browser not to clear projects when space runs low. It may say no.
  void navigator.storage?.persist?.().catch(() => false);
  const home = getProject().id;
  for (const file of files) {
    if (getProject().id !== home) return;
    const existing = getProject().media.find((asset) => asset.name === file.name && asset.size === file.size);
    if (existing) {
      if (onReady) onReady(existing.id);
      else report(file.name, 'This file is already in your library.');
      continue;
    }
    await withProbe(file, (probe, url, opened) => {
      const asset: MediaAsset = { id: createId(), kind: probe.kind, name: file.name, ...facts(file, probe) };
      void open(asset.id, opened, url, probe.thumbnail);
      actions.addAsset(asset);
      onReady?.(asset.id);
    });
  }
}

/** Reconnects a missing file to the clips that use it. */
export async function relinkFile(id: string, file: File): Promise<void> {
  dismissProblems();
  await withProbe(file, (probe, url, opened) => {
    const asset = findAsset(getProject(), id);
    if (!asset) return URL.revokeObjectURL(url);
    const next = facts(file, probe);
    if (probe.kind !== asset.kind) throw new Error(`Choose ${asset.kind === 'audio' ? 'a sound' : `${asset.kind === 'image' ? 'an' : 'a'} ${asset.kind}`} file to replace “${asset.name}”.`);
    if (next.duration < asset.duration) throw new Error(`This file is shorter than “${asset.name}”, so your clips would not fit.`);
    void open(id, opened, url, probe.thumbnail);
    actions.correctAsset(id, next);
  });
}

/** Lets go of the current project's files before another project opens. */
export function closeFiles(): void {
  for (const file of Object.values(library.get().files)) release(file);
  for (const strip of Object.values(library.get().strips)) URL.revokeObjectURL(strip.image);
  library.set({ files: {}, peaks: {}, strips: {}, problems: [] });
}

/** Reopens the current project's files from this device. */
export async function restoreFiles(): Promise<void> {
  const records = await loadMedia(getProject().media.map((asset) => asset.id));
  const files: LibraryState['files'] = {};
  for (const { id, file, thumbnail } of records) {
    files[id] = { url: URL.createObjectURL(file), thumbnailUrl: thumbnail && URL.createObjectURL(thumbnail), copy: 'saved' };
  }
  library.set({ files });
  const timed = new Set(getProject().media.filter((asset) => asset.kind !== 'image').map((asset) => asset.id));
  for (const { kind, id } of getProject().media) if (kind === 'video' && files[id]) queueFilmstrip(id, files[id].url, false);
  for (const { id, file } of records) if (timed.has(id)) queueWaveform(id, file, false);
  void clearUnusedMedia().catch((error: unknown) => console.error('Unused files could not be cleared', error));
}
