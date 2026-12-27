import { whenIdle } from '../idle.ts';
import { openVideo, showAt } from './wake.ts';

/** Small pictures taken along a video, side by side in one image, for drawing on its clips. */
export interface Filmstrip<Image = string> {
  /** An address for drawing, or the image itself for storing. */
  image: Image;
  count: number;
  /** Seconds between pictures. */
  step: number;
}

const CELL = 96;
/** Pictures in one row of the image. Phones refuse images that are too wide. */
export const STRIP_COLUMNS = 10;
const MOST = 60;
const SHORTEST_STEP = 0.5;
const PATIENCE_MS = 10_000;

/** `isWanted` is asked before each picture, so that work stops when the file is closed. */
export async function makeFilmstrip(url: string, duration: number, isWanted: () => boolean): Promise<Filmstrip<Blob> | null> {
  const count = Math.max(1, Math.min(MOST, Math.ceil(duration / SHORTEST_STEP)));
  const step = duration / count;
  const canvas = document.createElement('canvas');
  canvas.width = CELL * STRIP_COLUMNS;
  canvas.height = CELL * Math.ceil(count / STRIP_COLUMNS);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  // Opened only once nothing else needs a decoder.
  await whenIdle();
  if (!isWanted()) return null;
  const video = document.createElement('video');
  try {
    await openVideo(video, url, PATIENCE_MS);
    const { videoWidth: width, videoHeight: height } = video;
    const side = Math.min(width, height);
    for (let i = 0; i < count; i += 1) {
      await whenIdle();
      if (!isWanted()) return null;
      if (!(await showAt(video, (i + 0.5) * step, PATIENCE_MS))) return null;
      ctx.drawImage(video, (width - side) / 2, (height - side) / 2, side, side, (i % STRIP_COLUMNS) * CELL, Math.floor(i / STRIP_COLUMNS) * CELL, CELL, CELL);
    }
  } finally {
    // Frees the decoder. Phones allow only a few at once.
    video.removeAttribute('src');
    video.load();
  }
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7));
  return image && { image, count, step };
}
