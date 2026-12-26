import type { AudioClip, CanvasSettings, Clip, ColorAdjust, Crop, MediaAsset, Project, TextClip, Track, TrackKind, Transform } from '../types/project.ts';
import { createId, createTrack } from './project.ts';
import { isReversed, isTimed, MAX_SPEED, MIN_SPEED, NEUTRAL_COLOR, NO_CROP } from './source.ts';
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

export const assetClipTicks = (project: Project, asset: MediaAsset): number =>
  asset.kind === 'image'
    ? IMAGE_CLIP_TICKS
    : Math.max(ticksPerFrame(project.frameRate), floorToFrame(asset.duration, project.frameRate));

function createMediaClip(asset: MediaAsset, trackId: string, start: number, duration: number, scale: number): Clip {
  const base = { id: createId(), trackId, start, duration, mediaId: asset.id };
  const transform = { x: 0, y: 0, scale, rotation: 0, opacity: 1 };
  const sound = { sourceStart: 0, speed: 1, volume: 1, fadeIn: 0, fadeOut: 0 };
  const picture = { transform, crop: NO_CROP, color: NEUTRAL_COLOR };
  if (asset.kind === 'audio') return { ...base, ...sound, kind: 'audio' };
  if (asset.kind === 'image') return { ...base, ...picture, kind: 'image' };
  return { ...base, ...sound, ...picture, kind: 'video', reversed: false };
}

/**
 * Adds an imported file at the playhead. If something is already there, it goes
 * after the last clip on the track, so adding several files builds a sequence.
 * An overlay instead goes at the playhead on a track of its own, in front.
 */
export function addMediaClip(project: Project, at: number, assetId: string, overlay = false): { project: Project; clipId: string } | null {
  const asset = findAsset(project, assetId);
  if (!asset) return null;
  const duration = assetClipTicks(project, asset);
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

/** How much further a clip could reach at each end before its file runs out. */
function spare(project: Project, clip: Clip): { before: number; after: number } {
  if (!isTimed(clip)) return { before: Infinity, after: Infinity };
  const length = findAsset(project, clip.mediaId)?.duration ?? 0;
  const head = Math.max(0, clip.sourceStart / clip.speed);
  const tail = Math.max(0, (length - clip.sourceStart) / clip.speed - clip.duration);
  // Played backwards, the start of the clip is the end of the file.
  return isReversed(clip) ? { before: tail, after: head } : { before: head, after: tail };
}

/** Changes where a clip starts and ends while every moment that remains keeps its place. */
function resize(clip: Clip, start: number, duration: number): Clip {
  if (!isTimed(clip)) return { ...clip, start, duration };
  const cut = isReversed(clip) ? clip.start + clip.duration - (start + duration) : start - clip.start;
  return { ...clip, start, duration, sourceStart: Math.max(0, Math.round(clip.sourceStart + cut * clip.speed)) };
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
  let duration = Math.min(wanted, clip.duration + floorToFrame(spare(project, clip).after, project.frameRate));
  let start = snapToFrame(timing.start ?? clip.start, project.frameRate);
  if (timing.duration === undefined) start = Math.min(start, ceiling - duration);
  start = Math.max(floor, start);
  duration = Math.min(duration, ceiling - start);
  if (start === clip.start && duration === clip.duration) return project;
  return replaceClip(project, resize({ ...clip, start }, start, duration));
}

export interface MediaPatch {
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  crop?: Crop;
  color?: ColorAdjust;
  reversed?: boolean;
}

/** Changes sound and picture settings. Settings a clip does not have are ignored. */
export function updateMedia(project: Project, id: string, patch: MediaPatch): Project {
  const clip = findClip(project, id);
  if (!clip || clip.kind === 'text' || isClipLocked(project, clip)) return project;
  const known = Object.fromEntries(Object.entries(patch).filter(([key]) => key in clip)) as Partial<Clip>;
  return changes(clip, known) ? replaceClip(project, { ...clip, ...known } as Clip) : project;
}

/**
 * Changes speed while showing the same part of the file, so the clip gets shorter or
 * longer. If it would run into the clips after it, they move along to make room.
 */
export function setSpeed(project: Project, id: string, speed: number): Project {
  const clip = findClip(project, id);
  if (!clip || !isTimed(clip) || isClipLocked(project, clip)) return project;
  const next = Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(speed * 100) / 100));
  if (next === clip.speed) return project;
  const frame = ticksPerFrame(project.frameRate);
  const length = findAsset(project, clip.mediaId)?.duration ?? 0;
  const available = floorToFrame((length - clip.sourceStart) / next, project.frameRate);
  const wanted = snapToFrame((clip.duration * clip.speed) / next, project.frameRate);
  const duration = Math.max(frame, Math.min(wanted, available));

  const isLater = (other: Clip) => other.trackId === clip.trackId && other.start > clip.start;
  const nextStart = Math.min(Infinity, ...project.clips.filter(isLater).map((other) => other.start));
  const shift = Math.max(0, clip.start + duration - nextStart);
  const clips = project.clips.map((other) => {
    if (other.id === id) return { ...clip, speed: next, duration };
    return shift > 0 && isLater(other) ? { ...other, start: other.start + shift } : other;
  });
  return { ...project, clips };
}

/** Puts a video's sound on an audio track of its own and silences the original. */
export function separateSound(project: Project, id: string): { project: Project; clipId: string } | null {
  const clip = findClip(project, id);
  if (clip?.kind !== 'video' || clip.reversed || isClipLocked(project, clip)) return null;
  const { trackId, tracks } = roomyTrack(project, 'audio', clip.start, clip.duration);
  const { start, duration, mediaId, sourceStart, speed, volume, fadeIn, fadeOut } = clip;
  const sound: AudioClip = { id: createId(), kind: 'audio', trackId, start, duration, mediaId, sourceStart, speed, volume, fadeIn, fadeOut };
  const silenced = replaceClip(project, { ...clip, volume: 0 });
  return { project: { ...silenced, tracks, clips: [...silenced.clips, sound] }, clipId: sound.id };
}

/** The clip that directly continues this one, as after a split, or undefined. */
export function continuation(project: Project, id: string): Clip | undefined {
  const clip = findClip(project, id);
  if (!clip || clip.kind === 'text') return undefined;
  const next = project.clips.find((other) => other.trackId === clip.trackId && other.start === clip.start + clip.duration);
  if (!next || next.kind !== clip.kind || next.mediaId !== clip.mediaId) return undefined;
  if (!isTimed(clip) || !isTimed(next)) return next;
  if (next.speed !== clip.speed || isReversed(next) !== isReversed(clip)) return undefined;
  const [first, second] = isReversed(clip) ? [next, clip] : [clip, next];
  // Speeds that do not divide evenly can leave the parts a tick or two out.
  return Math.abs(first.sourceStart + first.duration * first.speed - second.sourceStart) <= 2 ? next : undefined;
}

/** Joins a clip with the one that continues it, keeping the first clip's settings. */
export function joinNext(project: Project, id: string): Project {
  const clip = findClip(project, id);
  const next = continuation(project, id);
  if (!clip || !next || isClipLocked(project, clip)) return project;
  const joined = resize(clip, clip.start, clip.duration + next.duration);
  const whole = isTimed(joined) && isTimed(next) ? { ...joined, fadeOut: next.fadeOut } : joined;
  return { ...project, clips: project.clips.filter((other) => other.id !== next.id).map((other) => (other.id === id ? whole : other)) };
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

const ACCEPTS: Record<TrackKind, Clip['kind'][]> = {
  text: ['text'],
  overlay: ['video', 'image'],
  video: ['video', 'image'],
  audio: ['audio'],
};

/** Whether a clip of this kind may be dropped on this track. */
export const canHold = (track: Track, kind: Clip['kind']): boolean => !track.locked && ACCEPTS[track.kind].includes(kind);

/** The free position closest to the one asked for. There is always one after the last clip. */
function nearestFree(project: Project, trackId: string, start: number, duration: number, ignoreId?: string): number {
  const others = project.clips
    .filter((clip) => clip.trackId === trackId && clip.id !== ignoreId)
    .sort((a, b) => a.start - b.start);
  const positions: number[] = [];
  let gapStart = 0;
  for (const other of [...others, null]) {
    const gapEnd = other ? other.start : Infinity;
    if (gapEnd - gapStart >= duration) positions.push(Math.min(Math.max(start, gapStart), gapEnd - duration));
    if (other) gapStart = other.start + other.duration;
  }
  return positions.reduce((best, position) => (Math.abs(position - start) < Math.abs(best - start) ? position : best));
}

/** Moves a clip in time and between tracks, settling in the nearest space it fits. */
export function moveClip(project: Project, id: string, to: { trackId: string; start: number }): Project {
  const clip = findClip(project, id);
  const track = findTrack(project, to.trackId);
  if (!clip || !track || isClipLocked(project, clip) || !canHold(track, clip.kind)) return project;
  const wanted = Math.max(0, snapToFrame(to.start, project.frameRate));
  const start = nearestFree(project, track.id, wanted, clip.duration, id);
  if (start === clip.start && track.id === clip.trackId) return project;
  return replaceClip(project, { ...clip, trackId: track.id, start });
}

/** Drags one end of a clip to a moment. The other end, and the picture at it, stay where they are. */
export function trimClip(project: Project, id: string, edge: 'start' | 'end', to: number): Project {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip)) return project;
  if (edge === 'end') return setClipTiming(project, id, { duration: Math.max(0, to - clip.start) });

  const end = clip.start + clip.duration;
  const before = project.clips.filter((other) => other.trackId === clip.trackId && other.id !== id && other.start < clip.start);
  // Cannot reach past the clip before it, the start of the project, or the start of its file.
  const reach = clip.start - floorToFrame(Math.min(clip.start, spare(project, clip).before), project.frameRate);
  const earliest = Math.max(0, reach, ...before.map((other) => other.start + other.duration));
  const start = Math.min(end - ticksPerFrame(project.frameRate), Math.max(earliest, snapToFrame(to, project.frameRate)));
  return start === clip.start ? project : replaceClip(project, resize(clip, start, end - start));
}

/** Cuts a clip in two. Returns null unless both parts would be at least a frame long. */
export function splitClip(project: Project, id: string, at: number): { project: Project; clipId: string } | null {
  const clip = findClip(project, id);
  if (!clip || isClipLocked(project, clip)) return null;
  const cut = snapToFrame(at, project.frameRate);
  const first = cut - clip.start;
  const frame = ticksPerFrame(project.frameRate);
  if (first < frame || clip.duration - first < frame) return null;
  const left = resize(clip, clip.start, first);
  const right = { ...resize(clip, cut, clip.duration - first), id: createId() };
  // A fade belongs to the outer ends, not to the cut.
  if (isTimed(left)) left.fadeOut = 0;
  if (isTimed(right)) right.fadeIn = 0;
  const shortened = replaceClip(project, left);
  return { project: { ...shortened, clips: [...shortened.clips, right] }, clipId: right.id };
}

/** The clip a split would cut: the selected one, or the only one under the playhead. */
export function splitTarget(project: Project, selectedId: string | null, at: number): { clipId: string } | { reason: string } {
  const under = project.clips.filter((clip) => splitClip(project, clip.id, at));
  if (selectedId) {
    const selected = findClip(project, selectedId);
    if (selected && isClipLocked(project, selected)) return { reason: 'Unlock the track to edit this clip' };
    return under.some((clip) => clip.id === selectedId) ? { clipId: selectedId } : { reason: 'Move the playhead inside the clip first' };
  }
  const [only, ...rest] = under;
  if (!only) return { reason: 'Move the playhead over a clip first' };
  return rest.length > 0 ? { reason: 'Select which clip to split' } : { clipId: only.id };
}

/** Drops an imported file on a chosen track. Returns null if the track cannot hold it. */
export function dropMediaClip(project: Project, assetId: string, trackId: string, start: number): { project: Project; clipId: string } | null {
  const asset = findAsset(project, assetId);
  const track = findTrack(project, trackId);
  if (!asset || !track || !canHold(track, asset.kind)) return null;
  const duration = assetClipTicks(project, asset);
  const wanted = Math.max(0, snapToFrame(start, project.frameRate));
  const position = nearestFree(project, trackId, wanted, duration);
  const clip = createMediaClip(asset, trackId, position, duration, track.kind === 'overlay' ? OVERLAY_SCALE : 1);
  return { project: { ...project, clips: [...project.clips, clip] }, clipId: clip.id };
}

/** Swaps a track with its neighbour. Sound tracks stay below picture tracks. */
export function shiftTrack(project: Project, id: string, by: -1 | 1): Project {
  const index = project.tracks.findIndex((track) => track.id === id);
  const track = project.tracks[index];
  const other = project.tracks[index + by];
  if (!track || !other || (track.kind === 'audio') !== (other.kind === 'audio')) return project;
  return { ...project, tracks: project.tracks.with(index, other).with(index + by, track) };
}
