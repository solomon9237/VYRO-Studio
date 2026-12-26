import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { library } from '../../store/library.ts';
import type { AudioClip, Clip, Project, VideoClip } from '../../types/project.ts';

/**
 * Keeps browser media elements in step with the playhead.
 *
 * Elements are pooled and reused. Phones allow few video decoders, and iPhones only
 * let an element make sound once it has been started by a tap, so an element that
 * has been allowed to play is worth keeping.
 */
type TimedClip = VideoClip | AudioClip;

interface Slot {
  element: HTMLMediaElement;
  kind: TimedClip['kind'];
  clipId: string | null;
  url: string;
  /** Position asked for, in seconds, and the last one actually sent. */
  want: number;
  sent: number;
}

/** Upcoming clips are opened this early, so cuts do not show a gap. */
const LOOKAHEAD = 1.5 * TICKS_PER_SECOND;
/** Small differences are left alone, because correcting them causes an audible skip. */
const MAX_DRIFT = 0.2;
const SPARE_SLOTS = 2;
/** Above the largest canvas, extra image pixels only cost time. */
const MAX_IMAGE_SIDE = 3840;

const slots: Slot[] = [];
const images = new Map<string, { url: string; source: CanvasImageSource | null }>();
const listeners = new Set<() => void>();
let playing = false;

/** Called whenever a new picture is ready to be drawn. */
export function onPictureReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const announce = (): void => listeners.forEach((listener) => listener());

function createSlot(kind: Slot['kind']): Slot {
  const element = document.createElement(kind);
  element.preload = 'auto';
  if (element instanceof HTMLVideoElement) element.playsInline = true;
  const slot: Slot = { element, kind, clipId: null, url: '', want: 0, sent: -1 };
  element.addEventListener('loadedmetadata', () => sendSeek(slot));
  element.addEventListener('loadeddata', announce);
  // Scrubbing asks for positions faster than a decoder can answer, so only the latest is sent.
  element.addEventListener('seeked', () => {
    if (!playing && slot.want !== slot.sent) sendSeek(slot);
    else announce();
  });
  slots.push(slot);
  return slot;
}

function sendSeek(slot: Slot): void {
  if (slot.element.readyState < HTMLMediaElement.HAVE_METADATA) return;
  slot.sent = slot.want;
  slot.element.currentTime = slot.want;
}

function seekSlot(slot: Slot, seconds: number): void {
  if (slot.want === seconds && slot.sent === seconds) return;
  slot.want = seconds;
  if (!slot.element.seeking) sendSeek(slot);
}

function freeSlot(slot: Slot): void {
  slot.element.pause();
  slot.element.removeAttribute('src');
  slot.element.load();
  slot.clipId = null;
  slot.url = '';
  slot.sent = -1;
}

function slotFor(clip: TimedClip, url: string): Slot {
  const slot =
    slots.find((s) => s.clipId === clip.id) ??
    slots.find((s) => s.clipId === null && s.kind === clip.kind) ??
    createSlot(clip.kind);
  if (slot.url !== url) {
    slot.element.src = url;
    slot.url = url;
    slot.sent = -1;
  }
  slot.clipId = clip.id;
  return slot;
}

const isMuted = (project: Project, clip: Clip): boolean =>
  project.tracks.find((track) => track.id === clip.trackId)?.muted ?? false;

function start(slot: Slot): void {
  slot.element.play().catch((error: unknown) => {
    // Pausing during a start is normal. A refusal means no tap allowed sound, so at least show the picture.
    const refused = error instanceof DOMException && error.name === 'NotAllowedError';
    if (refused && playing && slot.kind === 'video' && !slot.element.muted) {
      slot.element.muted = true;
      slot.element.play().catch(() => undefined);
    }
  });
}

const isTimed = (clip: Clip): clip is TimedClip => clip.kind === 'video' || clip.kind === 'audio';
const isActive = (clip: Clip, tick: number): boolean => clip.start <= tick && tick < clip.start + clip.duration;

/** Matches every element to the project at this moment. */
export function syncMedia(project: Project, tick: number, isPlaying: boolean): void {
  const stopped = playing && !isPlaying;
  playing = isPlaying;
  const { files } = library.get();
  const horizon = isPlaying ? tick + LOOKAHEAD : tick;
  const needed = project.clips
    .filter(isTimed)
    .filter((clip) => clip.start <= horizon && tick < clip.start + clip.duration && files[clip.mediaId]);

  const neededIds = new Set(needed.map((clip) => clip.id));
  for (const slot of slots) if (slot.clipId && !neededIds.has(slot.clipId)) freeSlot(slot);

  for (const clip of needed) {
    const slot = slotFor(clip, files[clip.mediaId]?.url ?? '');
    const { element } = slot;
    // A hair past the frame boundary, so rounding cannot show the frame before.
    const position = toSeconds(clip.sourceStart + Math.max(0, tick - clip.start)) + 0.001;

    if (isPlaying && isActive(clip, tick)) {
      // Playing an ended element would start it again from the beginning.
      if (element.ended) continue;
      if (element.paused) {
        element.muted = isMuted(project, clip);
        start(slot);
      }
      if (!element.seeking && Math.abs(element.currentTime - position) > MAX_DRIFT) seekSlot(slot, position);
    } else {
      if (!element.paused) element.pause();
      // Playback moved the element on, so its last seek no longer says where it is.
      if (stopped) slot.sent = -1;
      seekSlot(slot, position);
    }
  }
}

/** Mute changes apply at once, even during playback. */
export function applyMute(project: Project): void {
  for (const slot of slots) {
    const clip = project.clips.find((other) => other.id === slot.clipId);
    if (clip) slot.element.muted = isMuted(project, clip);
  }
}

/** Must run directly inside the tap on Play, while the browser still allows sound to start. */
export function allowSound(project: Project): void {
  for (const kind of ['video', 'audio'] as const) {
    if (!project.clips.some((clip) => clip.kind === kind)) continue;
    while (slots.filter((slot) => slot.kind === kind && slot.clipId === null).length < SPARE_SLOTS) createSlot(kind);
  }
  for (const { element } of slots) {
    element.play().catch(() => undefined);
    element.pause();
  }
}

function imageFor(mediaId: string): CanvasImageSource | null {
  const url = library.get().files[mediaId]?.url;
  if (!url) return null;
  const cached = images.get(mediaId);
  if (cached?.url === url) return cached.source;

  const entry: { url: string; source: CanvasImageSource | null } = { url, source: null };
  images.set(mediaId, entry);
  const image = new Image();
  image.src = url;
  image.decode().then(
    () => {
      entry.source = shrink(image);
      announce();
    },
    (error: unknown) => console.error('Image could not be opened', error),
  );
  return null;
}

function shrink(image: HTMLImageElement): CanvasImageSource {
  const scale = MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight);
  if (scale >= 1) return image;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The picture to draw for a clip now, or null while it is loading. */
export function pictureFor(clip: Clip): CanvasImageSource | null {
  if (clip.kind === 'image') return imageFor(clip.mediaId);
  const slot = slots.find((s) => s.clipId === clip.id);
  if (!slot || !(slot.element instanceof HTMLVideoElement)) return null;
  return slot.element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? slot.element : null;
}

/** Waits until everything on screen shows exactly this moment, or until the time runs out. */
export async function mediaReady(project: Project, tick: number, timeoutMs: number): Promise<boolean> {
  const { files } = library.get();
  const active = project.clips.filter((clip) => isActive(clip, tick) && clip.kind !== 'text' && files[clip.mediaId]);
  const ready = (clip: Clip): boolean => {
    if (clip.kind === 'image') return pictureFor(clip) !== null;
    const slot = slots.find((s) => s.clipId === clip.id);
    if (!slot) return false;
    const { readyState, seeking } = slot.element;
    return readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !seeking && slot.want === slot.sent;
  };
  const deadline = performance.now() + timeoutMs;
  while (!active.every(ready)) {
    if (performance.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return true;
}
