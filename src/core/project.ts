import { SCHEMA_VERSION } from '../types/project.ts';
import type { AspectId, CanvasSettings, Project, Track, TrackKind } from '../types/project.ts';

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
  return { id: createId(), kind, name: `${TRACK_LABEL[kind]} ${number}`, hidden: false, locked: false };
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
    typeof value.hidden === 'boolean' && typeof value.locked === 'boolean'
  );
}

function isClip(value: unknown, trackIds: Set<unknown>): boolean {
  if (!isObject(value) || !isObject(value.transform)) return false;
  const t = value.transform;
  return (
    value.kind === 'text' && isString(value.id) && trackIds.has(value.trackId) &&
    isTick(value.start) && isTick(value.duration) && value.duration > 0 &&
    [t.x, t.y, t.scale, t.rotation, t.opacity].every(isNumber) &&
    isString(value.text) && isNumber(value.fontSize) && isColor(value.color) &&
    typeof value.bold === 'boolean' && typeof value.italic === 'boolean' &&
    ['left', 'center', 'right'].includes(value.align as string)
  );
}

/** Checks a project read from storage. Returns null rather than loading a damaged one. */
export function parseProject(value: unknown): Project | null {
  if (!isObject(value) || value.schemaVersion !== SCHEMA_VERSION) return null;
  const { canvas, tracks, clips } = value;
  if (!isString(value.id) || !isString(value.name) || !isNumber(value.createdAt) || !isNumber(value.updatedAt)) return null;
  if (![24, 25, 30, 60].includes(value.frameRate as number)) return null;
  if (!isObject(canvas) || !isNumber(canvas.width) || !isNumber(canvas.height) || !isColor(canvas.background)) return null;
  if (!['9:16', '16:9', '1:1', '4:5', 'custom'].includes(canvas.aspect as string)) return null;
  if (!Array.isArray(tracks) || !tracks.every(isTrack)) return null;
  const trackIds = new Set<unknown>(tracks.map((track: Track) => track.id));
  if (!Array.isArray(clips) || !clips.every((clip) => isClip(clip, trackIds))) return null;
  return value as unknown as Project;
}
