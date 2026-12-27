import { cleared, addShots, fitMusic } from '../../core/assemble.ts';
import { beatCuts, bestParts } from '../../core/moments.ts';
import { suggestColor } from '../../core/pictureAdvice.ts';
import { hasFile, isPicture } from '../../core/source.ts';
import { toSeconds } from '../../core/time.ts';
import { measurePeaks, PEAKS_PER_SECOND } from '../../engine/audio/peaks.ts';
import { pixelsOf } from '../../engine/pixels.ts';
import { seek } from '../../engine/playback.ts';
import { fillTemplate } from '../../engine/templates.ts';
import type { Template } from '../../engine/templates.ts';
import { startProject } from '../../storage/session.ts';
import { actions, getProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import { openPanel, openProperties, ui } from '../../store/ui.ts';
import type { MediaAsset, TransitionKind } from '../../types/project.ts';
import { importAndAdd, matchFormat } from '../panels/addToTimeline.ts';

/** Every way to begin a project from the home screen. */

/** Shows what is happening, and passes a failure on to the screen in view. */
async function working(message: string, work: () => Promise<void>): Promise<void> {
  ui.set({ working: message });
  try {
    await work();
  } finally {
    ui.set({ working: null });
  }
}

/** Opens a new project with these files on its timeline. False if none could be used, or the user moved on. */
async function begin(files: File[]): Promise<boolean> {
  await startProject();
  const { id } = getProject();
  await importAndAdd(files, 'end');
  if (getProject().id !== id || getProject().clips.length === 0) return false;
  matchFormat();
  seek(0);
  actions.select(null);
  return true;
}

const pictureAssets = (): MediaAsset[] => getProject().media.filter((asset) => asset.kind !== 'audio');

function selectFirstPicture(): void {
  const first = getProject().clips.find(isPicture);
  if (first) actions.select({ type: 'clip', id: first.id });
}

export type Then = 'nothing' | 'autoCaptions' | 'captions' | 'filters' | 'effects' | 'text' | 'transitions' | 'stickers' | 'speed' | 'crop' | 'adjust' | 'enhance' | 'retouch' | 'cutout' | 'reverse' | 'photo' | 'cover';

/** Opens the files with one tool ready to use on the first of them. */
export async function startWith(files: File[], then: Then = 'nothing'): Promise<void> {
  if (files.length === 0 || !(await begin(files)) || then === 'nothing') return;
  if (then === 'autoCaptions') return ui.set({ dialog: 'autoCaptions' });
  selectFirstPicture();
  const clip = getProject().clips.find(isPicture);
  switch (then) {
    case 'captions': case 'filters': case 'effects': case 'text': case 'transitions': case 'stickers': return openPanel(then);
    case 'speed': return openProperties({ title: 'Speed', sections: ['Speed'] });
    case 'crop': return openProperties({ title: 'Crop', sections: ['Crop'] });
    case 'adjust': return openProperties({ title: 'Adjust', sections: ['Colour'] });
    case 'cutout':
      return openProperties({ title: 'Background', sections: ['Remove background'] });
    case 'reverse':
      if (clip?.kind === 'video') actions.updateClip(clip.id, { reversed: true });
      return;
    case 'retouch':
      if (clip) actions.updateClip(clip.id, { effects: { ...clip.effects, smooth: 60 } });
      return openPanel('effects');
    case 'enhance':
      await enhanceAll();
      return openProperties({ title: 'Adjust', sections: ['Colour'] });
    case 'photo':
      ui.set({ exportKind: 'image' });
      return openPanel('filters');
    case 'cover':
      ui.set({ exportKind: 'image' });
      actions.addText(0, { text: 'YOUR TITLE', fontSize: 230, bold: false, y: 0.22, font: 'anton', shadow: true });
      return openProperties({ title: 'Edit text', sections: ['Text'] });
  }
}

/** Improves light and colour on every picture, each judged by itself. */
export async function enhanceAll(): Promise<void> {
  await working('Improving light and colour…', async () => {
    for (const clip of getProject().clips.filter(isPicture)) {
      const url = library.get().files[clip.mediaId]?.thumbnailUrl;
      if (url) actions.updateClip(clip.id, { color: suggestColor(await pixelsOf(url)) });
    }
  });
}

const JOINS: (TransitionKind | undefined)[] = [undefined, 'zoom', undefined, 'slide', undefined, 'dissolve'];

/** Cuts every file down to a short moment and changes picture on the beat of the music, if there is any. */
export async function autoCut(files: File[]): Promise<void> {
  if (files.length === 0 || !(await begin(files))) return;
  await working('Finding the best places to cut…', async () => {
    const { id } = getProject();
    const pictures = pictureAssets();
    if (pictures.length === 0) return;
    const music = getProject().clips.find((clip) => clip.kind === 'audio');
    const name = music && hasFile(music) ? getProject().media.find((asset) => asset.id === music.mediaId)?.name : undefined;
    const song = files.find((file) => file.name === name);
    const peaks = song ? await measurePeaks(song).catch(() => null) : null;
    if (getProject().id !== id) return;
    const cuts = beatCuts(peaks, PEAKS_PER_SECOND, pictures.length);
    const shots = pictures.map((asset, i) => {
      const length = (cuts[i] ?? 0) - (cuts[i - 1] ?? 0);
      // Openings are often shaky, so the moment is taken from a little way in.
      const from = Math.max(0, (toSeconds(asset.duration) - length) * 0.3);
      return { assetId: asset.id, from, length, silent: Boolean(music), push: asset.kind === 'image' ? 0.1 : undefined, transition: i > 0 ? JOINS[i % JOINS.length] : undefined };
    });
    actions.replace(fitMusic(addShots(cleared(getProject(), true), shots)));
    seek(0);
  });
}

/** Keeps the liveliest parts of one long video. */
export async function autoClip(file: File | undefined, seconds: number): Promise<void> {
  if (!file || !(await begin([file]))) return;
  await working('Looking for the liveliest parts…', async () => {
    const { id, media } = getProject();
    const asset = media.find(({ kind }) => kind === 'video');
    if (!asset) return;
    const peaks = await measurePeaks(file).catch(() => null);
    if (getProject().id !== id) return;
    const parts = bestParts(peaks, PEAKS_PER_SECOND, toSeconds(asset.duration), seconds);
    actions.replace(addShots(cleared(getProject()), parts.map(({ from, length }) => ({ assetId: asset.id, from, length }))));
    seek(0);
  });
}

export async function useTemplate(template: Template, files: File[]): Promise<void> {
  if (files.length === 0 || !(await begin(files))) return;
  actions.replace(fitMusic(fillTemplate(cleared(getProject(), true), template, pictureAssets().map(({ id }) => id))));
  actions.rename(template.name);
  seek(0);
}
