import type { MediaKind } from '../../types/project.ts';

/** Everything the library needs to know about a file before it can be used. */
export interface Probe {
  kind: MediaKind;
  /** Seconds. Zero for images. */
  duration: number;
  width: number;
  height: number;
  thumbnail: Blob | null;
}

const TIMEOUT_MS = 20_000;
const THUMBNAIL_SIDE = 320;

const EXTENSIONS: Record<string, MediaKind> = {
  mp4: 'video', m4v: 'video', mov: 'video', webm: 'video', mkv: 'video', avi: 'video', '3gp': 'video',
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', avif: 'image', heic: 'image', svg: 'image',
  mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', opus: 'audio', flac: 'audio',
};

/** Phones often leave the type empty, so the file name is the second clue. */
export function kindOf(file: { name: string; type: string }): MediaKind | null {
  const family = file.type.split('/')[0];
  if (family === 'video' || family === 'image' || family === 'audio') return family;
  return EXTENSIONS[file.name.split('.').at(-1)?.toLowerCase() ?? ''] ?? null;
}

function once(target: EventTarget, event: string, failure: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (finish: () => void) => {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener('error', onError);
      finish();
    };
    const onEvent = () => done(resolve);
    const onError = () => done(() => reject(new Error(failure)));
    const timer = setTimeout(onError, TIMEOUT_MS);
    target.addEventListener(event, onEvent);
    target.addEventListener('error', onError);
  });
}

async function thumbnailOf(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  const scale = Math.min(1, THUMBNAIL_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.75));
}

async function probeImage(url: string): Promise<Probe> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error('This browser cannot open this image. Save it as JPG or PNG and try again.');
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) throw new Error('This image has no fixed size. Save it as PNG and try again.');
  return { kind: 'image', duration: 0, width, height, thumbnail: await thumbnailOf(image, width, height) };
}

async function probeTimed(url: string, kind: 'video' | 'audio'): Promise<Probe> {
  const element = document.createElement(kind);
  element.preload = 'auto';
  element.muted = true;
  if (element instanceof HTMLVideoElement) element.playsInline = true;
  const unreadable = kind === 'video'
    ? 'This browser cannot play this video. Convert it to MP4 (H.264) and try again.'
    : 'This browser cannot play this sound file. Convert it to MP3 and try again.';
  try {
    const metadata = once(element, 'loadedmetadata', unreadable);
    element.src = url;
    await metadata;

    // Screen recordings often lack a length. Seeking far past the end makes the browser work it out.
    if (element.duration === Infinity) {
      const found = once(element, 'durationchange', unreadable);
      element.currentTime = 1e7;
      await found;
    }
    const { duration } = element;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('This file has no playable content.');
    if (!(element instanceof HTMLVideoElement)) return { kind: 'audio', duration, width: 0, height: 0, thumbnail: null };

    const { videoWidth: width, videoHeight: height } = element;
    if (!width || !height) {
      throw new Error('This browser can read the sound but not the picture. Convert the video to MP4 (H.264) and try again.');
    }
    const shown = once(element, 'seeked', unreadable);
    element.currentTime = Math.min(1, duration / 4);
    await shown;
    if (element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await once(element, 'canplay', unreadable);
    return { kind: 'video', duration, width, height, thumbnail: await thumbnailOf(element, width, height) };
  } finally {
    // Frees the decoder. Phones allow only a few at once.
    element.removeAttribute('src');
    element.load();
  }
}

export async function probeFile(file: File, url: string): Promise<Probe> {
  const kind = kindOf(file);
  if (!kind) throw new Error('Not a video, image or sound file.');
  if (file.size === 0) throw new Error('This file is empty.');
  return kind === 'image' ? probeImage(url) : probeTimed(url, kind);
}
