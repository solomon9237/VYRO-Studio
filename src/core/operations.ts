import type { CanvasSettings, Clip, MediaAsset, Project, TextClip, Track, TrackKind, Transform } from '../types/project.ts';
import { createId, createTrack } from './project.ts';
import { floorToFrame, snapToFrame, ticksPerFrame, TICKS_PER_SECOND } from './time.ts';

/**
 * Every edit is a pure function: project in, new project out. An edit that
 * changes nothing returns the same object, so it never creates an undo step.
 */

export const DEFAULT_CLIP_TICKS = 3 * TICKS_PER_SECOND;
export const IMAGE_CLIP_TICKS = 5 * TICKS_PER_SECOND;
const OVERLAY_SCALE = 0.45;

export type TextStyle = Pick<TextClip, 'text' | 'fontSize' | 'bold'> & { y: number };
export type TextPatch = Partial<Omit<TextClip, 'id' | 'kind' | 'trackId' | 'start' | 'duration' | 'transform'>>;

export const projectDuration = (project: Project): number =>
  project.clips.reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0);

export const findClip = (project: Project, id: string | null): Clip | undefined =>
  project.clips.find((clip) => clip.id === id);

export const findTrack = (project: Project, id: string | null): Track | undefined =>
  project.tracks.find((track) => track.id === id);

export const findAsset = (project: Project, id: string): MediaAsset | undefined =>
  project.media.find((asset) => asset.id === id);

export const clipName = (project: Project, clip: Clip): string =>
  clip.kind === 'text' ? clip.text.replaceAll('\n', ' ') || 'Empty text' : (findAsset(project, clip.mediaId)?.name ?? 'Missing file');

export const isClipLocked = (project: Project, clip: Clip): boolean =>
  findTrack(project, clip.trackId)?.locked ?? false;

function isFree(project: Project, trackId: string, start: number, duration: number): boolean {
  return !project.clips.some(
    (clip) => clip.trackId === trackId && clip.start < start + duration && start < clip.start + clip.duration,
  );
}

/** An unlocked, visible track with room at this time, or a new one in front of the others. */
function roomyTrack(project: Project, kind: TrackKind, start: number, duration: number, preferred?: string) {
  const usable = project.tracks.filter((track) => track.kind === kind && !track.locked && !track.hidden);
  usable.sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
  const existing = usable.find((track) => isFree(project, track.id, start, duration));
  if (existing) return { trackId: existing.id, tracks: project.tracks };
  const withTrack = addTrack(project, kind);
  return { trackId: withTrack.trackId, tracks: withTrack.project.tracks };
}

export function addTextClip(project: Project, at: number, style: TextStyle): { project: Project; clipId: string } {
  const start = snapToFrame(at, project.frameRate);
  const { trackId, tracks } = roomyTrack(project, 'text', start, DEFAULT_CLIP_TICKS);
  const clip: TextClip = {
    id: createId(),
    kind: 'text',
    trackId,
    start,
    duration: DEFAULT_CLIP_TICKS,
    transform: { x: 0, y: style.y, scale: 1, rotation: 0, opacity: 1 },
    text: style.text,
    fontSize: style.fontSize,
    bold: style.bold,
    italic: false,
    color: '#ffffff',
    align: 'center',
  };
  return { project: { ...project, tracks, clips: [...project.clips, clip] }, clipId: clip.id };
}

function createMediaClip(asset: MediaAsset, trackId: string, start: number, duration: number, scale: number): Clip {
  const base = { id: createId(), trackId, start, duration, mediaId: asset.id };
  const transform = { x: 0, y: 0, scale, rotation: 0, opacity: 1 };
  if (asset.kind === 'audio') return { ...base, kind: 'audio', sourceStart: 0 };
  if (asset.kind === 'image') return { ...base, kind: 'image', transform };
  return { ...base, kind: 'video', sourceStart: 0, transform };
}

/**
 * Adds an imported file at the playhead. If something is already there, it goes
 * after the last clip on the track, so adding several files builds a sequence.
 * An overlay instead goes at the playhead on a track of its own, in front.
 */
export function addMediaClip(project: Project, at: number, assetId: string, overlay = false): { project: Project; clipId: string } | null {
  const asset = findAsset(project, assetId);
  if (!asset) return null;
  const frame = ticksPerFrame(project.frameRate);
  const duration = asset.kind === 'image' ? IMAGE_CLIP_TICKS : Math.max(frame, floorToFrame(asset.duration, project.frameRate));
  let start = snapToFrame(at, project.frameRate);

  const onTop = overlay && asset.kind !== 'audio';
  let target: { trackId: string; tracks: Track[] };
  if (onTop) {
    target = roomyTrack(project, 'overlay', start, duration);
  } else {
    const kind: TrackKind = asset.kind === 'audio' ? 'audio' : 'video';
    // The rearmost track is the main one; later tracks are added in front of it.
    const main = project.tracks.findLast((track) => track.kind === kind && !track.locked && !track.hidden);
    if (main && !isFree(project, main.id, start, duration)) {
      start = Math.max(...project.clips.filter((c) => c.trackId === main.id).map((c) => c.start + c.duration));
    }
    target = main ? { trackId: main.id, tracks: project.tracks } : roomyTrack(project, kind, start, duration);
  }
  const clip = createMediaClip(asset, target.trackId, start, duration, onTop ? OVERLAY_SCALE : 1);
  return { project: { ...project, tracks: target.tracks, clips: [...project.clips, clip] }, clipId: clip.id };
}

export const addAsset = (project: Project, asset: MediaAsset): Project => ({ ...project, media: [...project.media, asset] });

export function updateAsset(project: Project, id: string, patch: Partial<Omit<MediaAsset, 'id' | 'kind'>>): Project {
  const asset = findAsset(project, id);
  if (!asset || !changes(asset, patch)) return project;
  return { ...project, media: project.media.map((other) => (other.id === id ? { ...other, ...patch } : other)) };
}

const usesAsset = (clip: Clip, id: string): boolean => clip.kind !== 'text' && clip.mediaId === id;

export const clipsUsing = (project: Project, assetId: string): Clip[] => project.clips.filter((clip) => usesAsset(clip, assetId));

/** Removes a file and every clip made from it. Refused while one of those clips is on a locked track. */
export function removeAsset(project: Project, id: string): Project {
  if (!findAsset(project, id) || clipsUsing(project, id).some((clip) => isClipLocked(project, clip))) return project;
  return {
    ...project,
    media: project.media.filter((asset) => asset.id !== id),
    clips: project.clips.filter((clip) => !usesAsset(clip, id)),
  };
}

function replaceClip(project: Project, next: Clip): Project {
  return { ...project, clips: project.clips.map((clip) => (clip.id === next.id ? next : clip)) };
}

const changes = <T extends object>(target: T, patch: Partial<T>): boolean =>
  (Object.keys(patch) as (keyof T)[]).some((key) => target[key] !== patch[key]);

export function updateText(project: Project, id: string, patch: TextPatch): Project {
  const clip = findClip(project, id);
  if (clip?.kind !== 'text' || isClipLocked(project, clip) || !changes(clip, patch)) return project;
  return replaceClip(project, { ...clip, ...patch });
}

export function updateTransform(project: Project, id: string, patch: Partial<Transform>): Project {
  const clip = findClip(project, id);
  if (!clip || clip.kind === 'audio' || isClipLocked(project, clip) || !changes(clip.transform, patch)) return project;
  return replaceClip(project, { ...clip, transform: { ...clip.transform, ...patch } });
}

/** Longest this clip can be. Video and sound cannot run past the end of their file. */
function longestDuration(project: Project, clip: Clip): number {
  if (clip.kind !== 'video' && clip.kind !== 'audio') return Infinity;
  const source = findAsset(project, clip.mediaId)?.duration ?? 0;
  return Math.max(ticksPerFrame(project.frameRate), floorToFrame(source - clip.sourceStart, project.frameRate));
}

/** Moves or resizes a clip, stopping at its neighbours so clips on a track never overlap. */
export function setClipTiming(project: Project, id: string, timing: { start?: number; duration?: number }): Project {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip)) return project;
  const frame = ticksPerFrame(project.frameRate);
  const others = project.clips.filter((other) => other.trackId === clip.trackId && other.id !== id);
  const floor = Math.max(0, ...others.filter((o) => o.start < clip.start).map((o) => o.start + o.duration));
  const ceiling = Math.min(Infinity, ...others.filter((o) => o.start > clip.start).map((o) => o.start));

  const wanted = Math.max(frame, snapToFrame(timing.duration ?? clip.duration, project.frameRate));
  let duration = Math.min(wanted, longestDuration(project, clip));
  let start = snapToFrame(timing.start ?? clip.start, project.frameRate);
  if (timing.duration === undefined) start = Math.min(start, ceiling - duration);
  start = Math.max(floor, start);
  duration = Math.min(duration, ceiling - start);
  if (start === clip.start && duration === clip.duration) return project;
  return replaceClip(project, { ...clip, start, duration });
}

export function removeClip(project: Project, id: string): Project {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip)) return project;
  return { ...project, clips: project.clips.filter((other) => other.id !== id) };
}

/** Places the copy straight after the original, on the same track if there is room. */
export function duplicateClip(project: Project, id: string): { project: Project; clipId: string } | null {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip)) return null;
  const start = clip.start + clip.duration;
  const { trackId, tracks } = roomyTrack(project, findTrack(project, clip.trackId)?.kind ?? 'video', start, clip.duration, clip.trackId);
  const copy: Clip = { ...clip, id: createId(), trackId, start };
  return { project: { ...project, tracks, clips: [...project.clips, copy] }, clipId: copy.id };
}

const TRACK_ORDER: TrackKind[] = ['text', 'overlay', 'video', 'audio'];

/** New tracks go in front of others of their kind, keeping text above overlays above video above audio. */
export function addTrack(project: Project, kind: TrackKind): { project: Project; trackId: string } {
  const track = createTrack(kind, project.tracks);
  const rank = TRACK_ORDER.indexOf(kind);
  const found = project.tracks.findIndex((other) => TRACK_ORDER.indexOf(other.kind) >= rank);
  const index = found === -1 ? project.tracks.length : found;
  return { project: { ...project, tracks: project.tracks.toSpliced(index, 0, track) }, trackId: track.id };
}

export function updateTrack(project: Project, id: string, patch: Partial<Omit<Track, 'id' | 'kind'>>): Project {
  const track = findTrack(project, id);
  if (!track || !changes(track, patch)) return project;
  return { ...project, tracks: project.tracks.map((other) => (other.id === id ? { ...other, ...patch } : other)) };
}

export function removeTrack(project: Project, id: string): Project {
  const track = findTrack(project, id);
  if (!track || track.locked) return project;
  return {
    ...project,
    tracks: project.tracks.filter((other) => other.id !== id),
    clips: project.clips.filter((clip) => clip.trackId !== id),
  };
}

export function updateCanvas(project: Project, patch: Partial<CanvasSettings>): Project {
  if (!changes(project.canvas, patch)) return project;
  return { ...project, canvas: { ...project.canvas, ...patch } };
}
