import type { CanvasSettings, Clip, Project, TextClip, Track, TrackKind } from '../types/project.ts';
import { createId, createTrack } from './project.ts';
import { snapToFrame, ticksPerFrame, TICKS_PER_SECOND } from './time.ts';

/**
 * Every edit is a pure function: project in, new project out. An edit that
 * changes nothing returns the same object, so it never creates an undo step.
 */

export const DEFAULT_CLIP_TICKS = 3 * TICKS_PER_SECOND;

export type TextStyle = Pick<TextClip, 'text' | 'fontSize' | 'bold'> & { y: number };
export type ClipPatch = Partial<Omit<TextClip, 'id' | 'kind' | 'trackId' | 'start' | 'duration' | 'transform'>>;

export const projectDuration = (project: Project): number =>
  project.clips.reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0);

export const findClip = (project: Project, id: string | null): Clip | undefined =>
  project.clips.find((clip) => clip.id === id);

export const findTrack = (project: Project, id: string | null): Track | undefined =>
  project.tracks.find((track) => track.id === id);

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

function replaceClip(project: Project, next: Clip): Project {
  return { ...project, clips: project.clips.map((clip) => (clip.id === next.id ? next : clip)) };
}

const changes = <T extends object>(target: T, patch: Partial<T>): boolean =>
  (Object.keys(patch) as (keyof T)[]).some((key) => target[key] !== patch[key]);

export function updateClip(project: Project, id: string, patch: ClipPatch): Project {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip) || !changes(clip, patch)) return project;
  return replaceClip(project, { ...clip, ...patch });
}

export function updateTransform(project: Project, id: string, patch: Partial<Clip['transform']>): Project {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip) || !changes(clip.transform, patch)) return project;
  return replaceClip(project, { ...clip, transform: { ...clip.transform, ...patch } });
}

/** Moves or resizes a clip, stopping at its neighbours so clips on a track never overlap. */
export function setClipTiming(project: Project, id: string, timing: { start?: number; duration?: number }): Project {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip)) return project;
  const frame = ticksPerFrame(project.frameRate);
  const others = project.clips.filter((other) => other.trackId === clip.trackId && other.id !== id);
  const floor = Math.max(0, ...others.filter((o) => o.start < clip.start).map((o) => o.start + o.duration));
  const ceiling = Math.min(Infinity, ...others.filter((o) => o.start > clip.start).map((o) => o.start));

  let duration = Math.max(frame, snapToFrame(timing.duration ?? clip.duration, project.frameRate));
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
  const { trackId, tracks } = roomyTrack(project, clip.kind, start, clip.duration, clip.trackId);
  const copy: Clip = { ...clip, id: createId(), trackId, start, transform: { ...clip.transform } };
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
