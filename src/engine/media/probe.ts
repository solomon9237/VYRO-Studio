import type { MediaKind } from '../../types/project.ts';
import { readMp4 } from '../export/mp4Reader.ts';
import { hasPicture, oneOf, showAt, wake } from './wake.ts';

/** Everything the library needs to know about a file before it can be used. */
export interface Probe {
  kind: MediaKind;
  /** Seconds. Zero for images. */
  duration: number;
  width: number;
  height: number;
  thumbnail: Blob | null;
}

const FACTS_MS = 6000;
const PICTURE_MS = 2000;
/** Lets the phone let go of other videos before a second try. */
const REST_MS = 400;
/** A copy fills memory, so very large files are tried again as they are. */
const MOST_COPIED = 200_000_000;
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

/** The browser said no, which waiting will not change. Anything else may be a phone that is busy or slow. */
class Refused extends Error {}

const REFUSED = {
  video: 'This browser cannot play this video. Convert it to MP4 (H.264) and try again.',
  audio: 'This browser cannot play this sound file. Convert it to MP3 and try again.',
};

async function probeTimed(url: string, kind: 'video' | 'audio'): Promise<Probe> {
  const element = document.createElement(kind);
  element.preload = 'auto';
  element.muted = true;
  if (element instanceof HTMLVideoElement) element.playsInline = true;
  const check = () => {
    if (element.error) throw new Refused(REFUSED[kind]);
    if (element.readyState < HTMLMediaElement.HAVE_METADATA) throw new Error('This device took too long to open the file. Close other apps and tabs, then choose it again.');
  };
  try {
    const known = oneOf(element, ['loadedmetadata', 'error'], FACTS_MS);
    element.src = url;
    // iPhones can ignore a file on an element that is not told to load it.
    element.load();
    await known;
    check();

    // Screen recordings often lack a length. Seeking far past the end makes the browser work it out.
    if (element.duration === Infinity) {
      const found = oneOf(element, ['durationchange', 'error'], FACTS_MS);
      element.currentTime = 1e7;
      await found;
      check();
    }
    const { duration } = element;
    if (!Number.isFinite(duration) || duration <= 0) throw new Refused('This file has no playable content.');
    if (!(element instanceof HTMLVideoElement)) return { kind: 'audio', duration, width: 0, height: 0, thumbnail: null };

    await wake(element);
    const { videoWidth: width, videoHeight: height } = element;
    if (!width || !height) {
      throw new Refused('This browser can read the sound but not the picture. Convert the video to MP4 (H.264) and try again.');
    }
    // Only a small picture for the library, so a video is never turned away for lack of one.
    const shown = await showAt(element, Math.min(1, duration / 4), PICTURE_MS);
    const thumbnail = shown || hasPicture(element) ? await thumbnailOf(element, width, height).catch(() => null) : null;
    return { kind: 'video', duration, width, height, thumbnail };
  } finally {
    // Frees the decoder. Phones allow only a few at once.
    element.pause();
    element.removeAttribute('src');
    element.load();
  }
}

/** What the file itself says, for when the browser is too busy to answer. */
async function readFacts(file: File): Promise<Probe | null> {
  const video = (await readMp4(file).catch(() => [])).find((track) => track.kind === 'video' && track.width > 0);
  if (!video) return null;
  const duration = video.times.reduce((last, time) => Math.max(last, time), 0) + 1 / 30;
  const sideways = video.rotation % 180 !== 0;
  return duration > 0 ? { kind: 'video', duration, width: sideways ? video.height : video.width, height: sideways ? video.width : video.height, thumbnail: null } : null;
}

/** The file with its contents read into memory and its type filled in. Phones can take a chosen file back, or leave its type empty. */
async function copyOf(file: File): Promise<File> {
  const ending = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  const type = file.type || (ending === 'mov' ? 'video/quicktime' : `${kindOf(file)}/${ending === 'mp3' ? 'mpeg' : ending === 'm4v' ? 'mp4' : ending}`);
  let contents: ArrayBuffer;
  try {
    contents = await file.arrayBuffer();
  } catch {
    throw new Error('Your device did not hand over this file. If it is in iCloud or Google Photos, download it first, then choose it again.');
  }
  return new File([contents], file.name, { type, lastModified: file.lastModified });
}

export interface Opened {
  probe: Probe;
  /** The file to use from now on, and its address. */
  file: File;
  url: string;
}

/** Tries again before giving up, because phones often fail to open a video that is perfectly good. */
export async function probeFile(chosen: File): Promise<Opened> {
  const kind = kindOf(chosen);
  if (!kind) throw new Error('Not a video, image or sound file.');
  if (chosen.size === 0) throw new Error('This file is empty.');
  const attempt = async (file: File): Promise<Opened> => {
    const url = URL.createObjectURL(file);
    try {
      return { probe: kind === 'image' ? await probeImage(url) : await probeTimed(url, kind), file, url };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  };
  try {
    return await attempt(chosen);
  } catch (first) {
    if (kind === 'image') throw first;
    await new Promise((resolve) => setTimeout(resolve, REST_MS));
    const file = chosen.size <= MOST_COPIED ? await copyOf(chosen) : chosen;
    try {
      return await attempt(file);
    } catch (second) {
      const probe = kind === 'video' && !(second instanceof Refused) ? await readFacts(file) : null;
      if (!probe) throw second;
      return { probe, file, url: URL.createObjectURL(file) };
    }
  }
}
