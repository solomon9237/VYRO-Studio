import { FONTS } from './fonts.ts';
import { NEUTRAL_COLOR, NO_CROP } from './source.ts';
import { NO_ANIMATION, NO_EFFECTS, NO_FILTER, PLAIN_TEXT } from './visual.ts';
import { SCHEMA_VERSION } from '../types/project.ts';
import type { AspectId, CanvasSettings, MediaAsset, Project, Track, TrackKind } from '../types/project.ts';

export const createId = (): string => crypto.randomUUID();

export const ASPECTS: { id: Exclude<AspectId, 'custom'>; label: string; use: string; width: number; height: number }[] = [
  { id: '9:16', label: '9:16', use: 'TikTok, Reels, Shorts', width: 1080, height: 1920 },
  { id: '16:9', label: '16:9', use: 'YouTube, landscape', width: 1920, height: 1080 },
  { id: '1:1', label: '1:1', use: 'Instagram square', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5', use: 'Instagram portrait', width: 1080, height: 1350 },
];

export const MIN_CANVAS = 240;
export const MAX_CANVAS = 3840;

export const TRACK_LABEL: Record<TrackKind, string> = {
  text: 'Text',
  overlay: 'Overlay',
  video: 'Video',
  audio: 'Audio',
};

/** Video encoders need even dimensions, so odd sizes are never stored. */
export function toCanvasSize(value: number): number {
  const clamped = Math.min(MAX_CANVAS, Math.max(MIN_CANVAS, Math.round(value)));
  return clamped - (clamped % 2);
}

export function createTrack(kind: TrackKind, existing: Track[]): Track {
  const names = new Set(existing.map((track) => track.name));
  let number = 1;
  while (names.has(`${TRACK_LABEL[kind]} ${number}`)) number += 1;
  return { id: createId(), kind, name: `${TRACK_LABEL[kind]} ${number}`, hidden: false, muted: false, locked: false };
}

export function createProject(name = 'Untitled project'): Project {
  const now = Date.now();
  const canvas: CanvasSettings = { aspect: '9:16', width: 1080, height: 1920, background: '#000000' };
  const kinds: TrackKind[] = ['text', 'overlay', 'video', 'audio'];
  return {
    schemaVersion: SCHEMA_VERSION,
    id: createId(),
    name,
    createdAt: now,
    updatedAt: now,
    frameRate: 30,
    canvas,
    tracks: kinds.map((kind) => createTrack(kind, [])),
    clips: [],
    media: [],
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isTick = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isString = (value: unknown): value is string => typeof value === 'string';
const isColor = (value: unknown): value is string => isString(value) && /^#[0-9a-f]{6}$/i.test(value);

function isTrack(value: unknown): boolean {
  return (
    isObject(value) && isString(value.id) && isString(value.name) &&
    ['text', 'overlay', 'video', 'audio'].includes(value.kind as string) &&
    typeof value.hidden === 'boolean' && typeof value.muted === 'boolean' && typeof value.locked === 'boolean'
  );
}

function isAsset(value: unknown): boolean {
  return (
    isObject(value) && isString(value.id) && isString(value.name) &&
    ['video', 'image', 'audio'].includes(value.kind as string) &&
    isNumber(value.size) && isTick(value.duration) && isNumber(value.width) && isNumber(value.height)
  );
}

function isTransform(value: unknown): boolean {
  return isObject(value) && [value.x, value.y, value.scale, value.rotation, value.opacity].every(isNumber);
}

const ANIMATIONS = ['none', 'fade', 'zoom', 'pop', 'slide-up', 'slide-down', 'slide-left', 'slide-right'];
const FILTERS = ['none', 'cinematic', 'mono', 'noir', 'vintage', 'warm', 'cool', 'vivid', 'faded'];
const TRANSITIONS = ['fade', 'dissolve', 'slide', 'wipe', 'zoom', 'blur'];
const isPositive = (value: unknown): boolean => isTick(value) && value > 0;

function isVisual(value: Record<string, unknown>): boolean {
  const { animation, keyframes } = value;
  return (
    isTransform(value.transform) &&
    Array.isArray(keyframes) && keyframes.every((k) => isTransform(k) && Number.isInteger(k.at)) &&
    isObject(animation) && ANIMATIONS.includes(animation.in as string) && ANIMATIONS.includes(animation.out as string) &&
    isPositive(animation.inTicks) && isPositive(animation.outTicks)
  );
}

function isPictureLook({ filter, effects, cutout, transition }: Record<string, unknown>): boolean {
  return (
    isObject(filter) && FILTERS.includes(filter.id as string) && isNumber(filter.strength) &&
    isObject(effects) && [effects.blur, effects.sharpen, effects.vignette, effects.smooth].every(isNumber) &&
    (cutout === null || (isObject(cutout) && isColor(cutout.color) && isNumber(cutout.amount))) &&
    (transition === null || (isObject(transition) && TRANSITIONS.includes(transition.kind as string) && isPositive(transition.duration)))
  );
}

function isClip(value: unknown, trackIds: Set<unknown>, mediaKinds: Map<unknown, string>): boolean {
  if (!isObject(value) || !isString(value.id) || !trackIds.has(value.trackId)) return false;
  if (!isTick(value.start) || !isTick(value.duration) || value.duration === 0) return false;
  if (value.kind !== 'audio' && !isVisual(value)) return false;
  if (value.kind === 'sticker') return isString(value.symbol) && isColor(value.tint);
  if (value.kind === 'text') {
    return (
      isString(value.text) && isNumber(value.fontSize) && isColor(value.color) &&
      typeof value.bold === 'boolean' && typeof value.italic === 'boolean' &&
      ['left', 'center', 'right'].includes(value.align as string) &&
      Object.hasOwn(FONTS, String(value.font)) && isColor(value.accent) &&
      (value.background === null || isColor(value.background)) && (value.outline === null || isColor(value.outline)) &&
      ['none', 'type', 'words', 'highlight'].includes(value.reveal as string) &&
      typeof value.shadow === 'boolean' && typeof value.caption === 'boolean'
    );
  }
  const fileKind = mediaKinds.get(value.mediaId);
  if (fileKind !== value.kind && !(value.kind === 'audio' && fileKind === 'video')) return false;
  if (value.kind !== 'audio') {
    if (!isPictureLook(value)) return false;
    const { crop, color } = value;
    if (!isObject(crop) || ![crop.left, crop.top, crop.right, crop.bottom].every(isNumber)) return false;
    if (!isObject(color) || ![color.brightness, color.contrast, color.saturation].every(isNumber)) return false;
  }
  if (value.kind === 'image') return true;
  if (value.kind === 'video' && typeof value.reversed !== 'boolean') return false;
  return (
    [value.sourceStart, value.fadeIn, value.fadeOut].every(isTick) &&
    isNumber(value.speed) && value.speed > 0 && isNumber(value.volume) && value.volume >= 0
  );
}

/** Brings a project saved by an older version up to date. */
function upgrade(input: Record<string, unknown>): Record<string, unknown> {
  let value = input;
  if (value.schemaVersion === 1 && Array.isArray(value.tracks)) {
    const tracks = value.tracks.map((track: unknown) => (isObject(track) ? { ...track, muted: false } : track));
    value = { ...value, schemaVersion: 2, tracks, media: [] };
  }
  if (value.schemaVersion === 2 && Array.isArray(value.clips)) {
    const sound = { speed: 1, volume: 1, fadeIn: 0, fadeOut: 0 };
    const picture = { crop: NO_CROP, color: NEUTRAL_COLOR };
    const added: Record<string, object> = { video: { ...sound, ...picture, reversed: false }, image: picture, audio: sound };
    const clips = value.clips.map((clip: unknown) => (isObject(clip) ? { ...clip, ...added[String(clip.kind)] } : clip));
    value = { ...value, schemaVersion: 3, clips };
  }
  if (value.schemaVersion === 3 && Array.isArray(value.clips)) {
    const visual = { keyframes: [], animation: NO_ANIMATION };
    const picture = { ...visual, filter: NO_FILTER, effects: NO_EFFECTS, transition: null };
    const added: Record<string, object> = { text: { ...PLAIN_TEXT, ...visual }, video: picture, image: picture };
    const clips = value.clips.map((clip: unknown) => (isObject(clip) ? { ...clip, ...added[String(clip.kind)] } : clip));
    value = { ...value, schemaVersion: 4, clips };
  }
  if (value.schemaVersion === 4 && Array.isArray(value.clips)) {
    const clips = value.clips.map((clip: unknown) =>
      (isObject(clip) && isObject(clip.effects) ? { ...clip, effects: { ...clip.effects, smooth: 0 }, cutout: null } : clip));
    value = { ...value, schemaVersion: 5, clips };
  }
  return value;
}

/** Checks a project read from storage. Returns null rather than loading a damaged one. */
export function parseProject(input: unknown): Project | null {
  if (!isObject(input)) return null;
  const value = upgrade(input);
  if (value.schemaVersion !== SCHEMA_VERSION) return null;
  const { canvas, tracks, clips, media } = value;
  if (!isString(value.id) || !isString(value.name) || !isNumber(value.createdAt) || !isNumber(value.updatedAt)) return null;
  if (![24, 25, 30, 60].includes(value.frameRate as number)) return null;
  if (!isObject(canvas) || !isNumber(canvas.width) || !isNumber(canvas.height) || !isColor(canvas.background)) return null;
  if (!['9:16', '16:9', '1:1', '4:5', 'custom'].includes(canvas.aspect as string)) return null;
  if (!Array.isArray(tracks) || !tracks.every(isTrack)) return null;
  if (!Array.isArray(media) || !media.every(isAsset)) return null;
  const trackIds = new Set<unknown>(tracks.map((track: Track) => track.id));
  const mediaKinds = new Map<unknown, string>(media.map((asset: MediaAsset) => [asset.id, asset.kind]));
  if (!Array.isArray(clips) || !clips.every((clip) => isClip(clip, trackIds, mediaKinds))) return null;
  return value as unknown as Project;
}
