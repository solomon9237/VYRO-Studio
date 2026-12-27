import { continuation } from '../../core/operations.ts';
import { gainAt, hasFile, isReversed, isTimed, sourceMoment } from '../../core/source.ts';
import type { TimedClip } from '../../core/source.ts';
import { spanOf } from '../../core/transitions.ts';
import { ticksPerFrame, toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { library } from '../../store/library.ts';
import type { Clip, Project } from '../../types/project.ts';
import { connectSound, FADE_MS, resumeSound } from '../audio/output.ts';
import type { Output } from '../audio/output.ts';
import { hasPicture, wake } from './wake.ts';

/**
 * Keeps browser media elements in step with the playhead.
 *
 * Elements are pooled and reused. Phones allow few video decoders, and iPhones only
 * let an element make sound once it has been started by a tap, so an element that
 * has been allowed to play is worth keeping.
 */
interface Slot {
  element: HTMLMediaElement;
  kind: TimedClip['kind'];
  clipId: string | null;
  url: string;
  /** Position asked for, in seconds, and the last one actually sent. */
  want: number;
  sent: number;
  output: Output | null;
  /** Sound is really coming out, which on a phone is well after it was asked to play. */
  started: boolean;
  askedAt: number;
  /** A fade that ends in a pause or a jump. */
  fade: number;
  jumpedAt: number;
  /** The last picture, shown while a seek leaves the element with nothing to draw. */
  held: HTMLCanvasElement | null;
}

/** Upcoming clips are opened this early, so cuts do not show a gap. */
const LOOKAHEAD = 1.5 * TICKS_PER_SECOND;
/** Small differences are left alone, because correcting them causes an audible skip. */
const MAX_DRIFT = 0.2;
/** A jump can itself take long enough to be late, so there is time between them. */
const JUMP_REST_MS = 2000;
/** The clock waits this long for a slow start, then carries on without it. */
const MOST_WAIT_MS = 1000;
/** Holds the place of a slot that is fading out before it is freed. */
const LEAVING = 'leaving';
const SPARE_SLOTS = 2;
/** Above the largest canvas, extra image pixels only cost time. */
const MAX_IMAGE_SIDE = 3840;

const slots: Slot[] = [];
const images = new Map<string, { url: string; source: CanvasImageSource | null }>();
const listeners = new Set<() => void>();
let playing = false;
/** Seconds this device needs to begin playing, and to jump. Learned as it goes. */
let startDelay = 0.08;
let jumpDelay = 0.1;
let leader: Slot | null = null;

/** Called whenever a new picture is ready to be drawn. */
export function onPictureReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const announce = (): void => listeners.forEach((listener) => listener());

const learn = (known: number, ms: number): number => Math.min(0.5, Math.max(0.02, (known + ms / 1000) / 2));

function createSlot(kind: Slot['kind']): Slot {
  const element = document.createElement(kind);
  element.preload = 'auto';
  if (element instanceof HTMLVideoElement) element.playsInline = true;
  const slot: Slot = { element, kind, clipId: null, url: '', want: 0, sent: -1, output: null, started: false, askedAt: 0, fade: 0, jumpedAt: 0, held: null };
  element.addEventListener('loadedmetadata', () => {
    sendSeek(slot);
    if (element instanceof HTMLVideoElement) setTimeout(() => void wakeSlot(slot, element), WAKE_AFTER_MS);
  });
  element.addEventListener('loadeddata', announce);
  element.addEventListener('playing', () => {
    if (element.paused || slot.started) return;
    slot.started = true;
    startDelay = learn(startDelay, performance.now() - slot.askedAt);
  });
  // Scrubbing asks for positions faster than a decoder can answer, so only the latest is sent.
  element.addEventListener('seeked', () => {
    if (!element.paused) jumpDelay = learn(jumpDelay, performance.now() - slot.jumpedAt);
    if (element.paused && slot.want !== slot.sent) sendSeek(slot);
    else announce();
  });
  slots.push(slot);
  return slot;
}

const WAKE_AFTER_MS = 600;

/** Shows the picture of a paused video on phones that would otherwise wait for Play. */
async function wakeSlot(slot: Slot, element: HTMLVideoElement): Promise<void> {
  const { url } = slot;
  if (!url || playing || !element.paused || hasPicture(element)) return;
  element.muted = true;
  await wake(element, 0, () => playing);
  if (slot.url !== url || playing) return;
  slot.sent = -1;
  sendSeek(slot);
  announce();
}

const HELD_SIDE = 960;

/** Without this, scrubbing would flash black between pictures. */
function holdPicture(slot: Slot): void {
  const { element } = slot;
  if (!(element instanceof HTMLVideoElement) || element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const scale = Math.min(1, HELD_SIDE / Math.max(element.videoWidth, element.videoHeight));
  slot.held ??= document.createElement('canvas');
  slot.held.width = Math.round(element.videoWidth * scale);
  slot.held.height = Math.round(element.videoHeight * scale);
  slot.held.getContext('2d')?.drawImage(element, 0, 0, slot.held.width, slot.held.height);
}

function sendSeek(slot: Slot): void {
  if (slot.element.readyState < HTMLMediaElement.HAVE_METADATA) return;
  holdPicture(slot);
  slot.sent = slot.want;
  slot.element.currentTime = slot.want;
}

function seekSlot(slot: Slot, seconds: number): void {
  if (slot.want === seconds && slot.sent === seconds) return;
  slot.want = seconds;
  if (!slot.element.seeking) sendSeek(slot);
}

/** Fades the sound out, then does what would otherwise have cut it off. */
function afterFade(slot: Slot, action: () => void): void {
  slot.output?.silence();
  clearTimeout(slot.fade);
  slot.fade = window.setTimeout(() => {
    slot.fade = 0;
    action();
  }, FADE_MS);
}

function stop(slot: Slot, action: () => void): void {
  const { element } = slot;
  const end = () => {
    element.pause();
    slot.started = false;
    action();
  };
  if (element.paused || !slot.started) {
    clearTimeout(slot.fade);
    slot.fade = 0;
    end();
  } else afterFade(slot, end);
}

function release(slot: Slot): void {
  if (slot.clipId === LEAVING) return;
  slot.clipId = LEAVING;
  stop(slot, () => freeSlot(slot));
}

function freeSlot(slot: Slot): void {
  slot.element.removeAttribute('src');
  slot.element.load();
  slot.clipId = null;
  slot.url = '';
  slot.sent = -1;
  slot.held = null;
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
    slot.held = null;
  }
  slot.clipId = clip.id;
  return slot;
}

const isMuted = (project: Project, clip: Clip): boolean =>
  project.tracks.find((track) => track.id === clip.trackId)?.muted ?? false;

function start(slot: Slot): void {
  clearTimeout(slot.fade);
  slot.fade = 0;
  slot.started = false;
  slot.askedAt = performance.now();
  slot.output ??= connectSound(slot.element);
  slot.element.play().catch((error: unknown) => {
    // Pausing during a start is normal. A refusal means no tap allowed sound, so at least show the picture.
    const refused = error instanceof DOMException && error.name === 'NotAllowedError';
    if (refused && playing && slot.kind === 'video' && !slot.element.muted) {
      slot.element.muted = true;
      slot.element.play().catch(() => undefined);
    }
  });
}


/** On screen now, or taking part in a transition. */
function isActive(project: Project, clip: Clip, tick: number): boolean {
  const { from, to } = spanOf(project, clip);
  return from <= tick && tick < to;
}

/** The clip whose element can simply play on into this one, as after a split. */
function runsInto(project: Project, clip: TimedClip): Clip | undefined {
  if (isReversed(clip) || (clip.kind === 'video' && clip.transition)) return undefined;
  return project.clips.find((other) => other.start + other.duration === clip.start && other.trackId === clip.trackId && continuation(project, other.id) === clip);
}

/** Matches every element to the project at this moment. */
export function syncMedia(project: Project, tick: number, isPlaying: boolean): void {
  const stopped = playing && !isPlaying;
  playing = isPlaying;
  const { files } = library.get();
  const horizon = isPlaying ? tick + LOOKAHEAD : tick;
  const needed = project.clips.filter(isTimed).filter((clip) => {
    const { from, to } = spanOf(project, clip);
    if (from > horizon || tick >= to || !files[clip.mediaId]) return false;
    if (slots.some((slot) => slot.clipId === clip.id)) return true;
    const before = runsInto(project, clip);
    const slot = before && slots.find((other) => other.clipId === before.id);
    if (!slot) return true;
    // Opening the file again for the next part would make a cut where there is none.
    if (from > tick) return false;
    slot.clipId = clip.id;
    return true;
  });
  const lengths = new Map(project.media.map((asset) => [asset.id, asset.duration]));
  const frame = ticksPerFrame(project.frameRate);

  const neededIds = new Set(needed.map((clip) => clip.id));
  for (const slot of slots) if (slot.clipId && !neededIds.has(slot.clipId)) release(slot);

  for (const clip of needed) {
    const slot = slotFor(clip, files[clip.mediaId]?.url ?? '');
    const { element } = slot;
    const { from } = spanOf(project, clip);
    // A hair past the frame boundary, so rounding cannot show the frame before.
    const moment = sourceMoment(clip, Math.max(tick, from), frame, lengths.get(clip.mediaId) ?? 0);
    const position = toSeconds(moment.at) + 0.001;
    if (element.playbackRate !== clip.speed) element.playbackRate = clip.speed;
    const active = isActive(project, clip, tick);
    // Asked to play slightly ahead of its cut, by as long as this device takes to begin.
    const early = !active && !element.seeking && slot.sent === position && from - tick <= startDelay * TICKS_PER_SECOND;

    // Browsers cannot play backwards, so a reversed clip is shown by seeking from frame to frame.
    if (isPlaying && (active || early || (!element.paused && from > tick)) && !isReversed(clip) && !moment.held) {
      // Playing an ended element would start it again from the beginning.
      if (element.ended) continue;
      if (element.paused) {
        element.muted = isMuted(project, clip);
        start(slot);
      }
      // The event that says so can be missed.
      if (!slot.started && !element.seeking && element.currentTime > position + 0.05) slot.started = true;
      if (slot.fade) continue;
      slot.output?.setGain(active && slot.started && !element.seeking ? gainAt(clip, tick) : 0);
      // The clock follows the leader. Anything else that is far out jumps once, to where it will be needed.
      const isLate = Math.abs(element.currentTime - position) > MAX_DRIFT * Math.max(1, clip.speed);
      if (active && slot !== leader && slot.started && !element.seeking && isLate && performance.now() - slot.jumpedAt > JUMP_REST_MS) {
        slot.jumpedAt = performance.now();
        const target = position + (FADE_MS / 1000 + jumpDelay) * clip.speed;
        afterFade(slot, () => {
          slot.jumpedAt = performance.now();
          seekSlot(slot, target);
        });
      }
    } else if (!element.paused) {
      slot.want = position;
      // Playback moved the element on, so its last seek no longer says where it is.
      slot.sent = -1;
      if (!slot.fade || !slot.started) stop(slot, () => sendSeek(slot));
    } else {
      if (stopped) slot.sent = -1;
      seekSlot(slot, position);
    }
  }
}

/**
 * How many seconds the sound and picture are behind this moment. `wait` means they have
 * not begun yet. Null means nothing is playing that could be followed.
 *
 * The clock follows the media because the reverse does not work on a phone: jumping to
 * catch up takes time, so the element is late again and jumps again, with a click each time.
 */
export function behind(project: Project, tick: number): number | 'wait' | null {
  const runners = slots.flatMap((slot) => {
    const clip = project.clips.find((other) => other.id === slot.clipId);
    return clip && isTimed(clip) && isActive(project, clip, tick) && !isReversed(clip) && !slot.element.paused && !slot.element.ended ? [{ slot, clip }] : [];
  });
  const rank = ({ slot }: { slot: Slot }) => (slot.started ? 4 : 0) + (slot === leader ? 2 : 0) + (slot.kind === 'audio' ? 1 : 0);
  const first = runners.sort((a, b) => rank(b) - rank(a))[0];
  leader = first?.slot ?? null;
  if (!first) return null;
  const { slot, clip } = first;
  if (!slot.started || slot.element.seeking) return performance.now() - Math.max(slot.askedAt, slot.jumpedAt) < MOST_WAIT_MS ? 'wait' : null;
  return toSeconds(tick - clip.start - (slot.element.currentTime * TICKS_PER_SECOND - clip.sourceStart) / clip.speed);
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
  resumeSound();
  for (const kind of ['video', 'audio'] as const) {
    if (!project.clips.some((clip) => clip.kind === kind)) continue;
    while (slots.filter((slot) => slot.kind === kind && slot.clipId === null).length < SPARE_SLOTS) createSlot(kind);
  }
  for (const slot of slots) {
    const { element } = slot;
    slot.output ??= connectSound(element);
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

/** Images larger than any video are reduced once, instead of on every frame. */
export function shrink(image: HTMLImageElement): CanvasImageSource {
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
  if (!hasFile(clip)) return null;
  if (clip.kind === 'image') return imageFor(clip.mediaId);
  const slot = slots.find((s) => s.clipId === clip.id);
  if (!slot || !(slot.element instanceof HTMLVideoElement)) return null;
  return slot.element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? slot.element : slot.held;
}

/** Waits until everything on screen shows exactly this moment, or until the time runs out. */
export async function mediaReady(project: Project, tick: number, timeoutMs: number): Promise<boolean> {
  const { files } = library.get();
  const active = project.clips.filter((clip) => isActive(project, clip, tick) && hasFile(clip) && files[clip.mediaId]);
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
