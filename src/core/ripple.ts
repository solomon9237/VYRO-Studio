import type { Clip, Project, Track } from '../types/project.ts';
import { findClip, trimClip } from './operations.ts';
import { TICKS_PER_SECOND } from './time.ts';

/**
 * Keeps the main video in one piece: shortening, removing or moving a clip pulls
 * everything after it along instead of leaving a black gap.
 */

/** The bottom video track, which holds the main video. */
export const mainTrack = (project: Project): Track | undefined => project.tracks.findLast((track) => track.kind === 'video');

const endOf = (clip: Clip): number => clip.start + clip.duration;
const onTrack = (project: Project, trackId: string): Clip[] => project.clips.filter((clip) => clip.trackId === trackId).sort((a, b) => a.start - b.start);

/** Empty time in front of each clip on a track. */
function gaps(clips: Clip[]): Map<string, number> {
  let end = 0;
  return new Map(clips.map((clip) => {
    const gap = clip.start - end;
    end = endOf(clip);
    return [clip.id, gap];
  }));
}

/** Moves everything that starts at or after a moment, stopping any track whose earlier clips are in the way. */
function shiftFrom(project: Project, at: number, by: number, exceptId?: string): Project {
  if (by === 0) return project;
  const moves = (clip: Clip) => clip.start >= at && clip.id !== exceptId;
  const shifts = new Map(project.tracks.map((track) => {
    if (track.locked) return [track.id, 0];
    const clips = onTrack(project, track.id);
    const first = clips.find(moves);
    const blocked = Math.max(0, ...clips.filter((clip) => !moves(clip) && clip.id !== exceptId).map(endOf));
    return [track.id, first ? Math.max(by, Math.min(0, blocked - first.start)) : 0];
  }));
  return { ...project, clips: project.clips.map((clip) => (moves(clip) ? { ...clip, start: clip.start + (shifts.get(clip.trackId) ?? 0) } : clip)) };
}

/** Closes the gaps an edit opened in the main video. Gaps that were already there stay. */
export function closeGaps(before: Project, after: Project): Project {
  const main = mainTrack(after);
  if (!main || main.locked || main.id !== mainTrack(before)?.id) return after;
  const allowed = gaps(onTrack(before, main.id));
  let project = after;
  for (const { id } of onTrack(after, main.id)) {
    const gap = gaps(onTrack(project, main.id)).get(id) ?? 0;
    const extra = gap - Math.max(0, allowed.get(id) ?? 0);
    const clip = findClip(project, id);
    if (extra > 0 && clip) project = shiftFrom(project, clip.start, -extra);
  }
  return project;
}

export function isMainClip(project: Project, clip: Clip): boolean {
  const main = mainTrack(project);
  return main !== undefined && !main.locked && main.id === clip.trackId;
}

const ROOM = 86_400 * TICKS_PER_SECOND;

/** Trims a main clip where it stands. What follows moves to stay against its end. */
export function rippleTrim(project: Project, id: string, edge: 'start' | 'end', to: number): Project {
  const clip = findClip(project, id);
  if (!clip) return project;
  // Trimmed on its own, far from time zero, so only the length of its file limits it.
  const alone = { ...project, clips: [{ ...clip, start: clip.start + ROOM }] };
  const trimmed = findClip(trimClip(alone, id, edge, to + ROOM), id);
  if (!trimmed || trimmed.duration === clip.duration) return project;
  const shifted = shiftFrom(project, endOf(clip), trimmed.duration - clip.duration, id);
  return { ...shifted, clips: shifted.clips.map((other) => (other.id === id ? { ...trimmed, start: clip.start } : other)) };
}

/** Puts a main clip between two others, as if it were held at this start time. */
export function reorderMain(project: Project, id: string, start: number): Project {
  const clip = findClip(project, id);
  if (!clip) return project;
  const clips = onTrack(project, clip.trackId);
  const middle = (other: Clip) => other.start + other.duration / 2;
  const others = clips.filter((other) => other.id !== id);
  const index = others.filter((other) => middle(other) < start + clip.duration / 2).length;
  if (index === clips.indexOf(clip)) return project;

  const space = gaps(clips);
  const moved = new Map<string, number>();
  let end = 0;
  for (const other of others.toSpliced(index, 0, clip)) {
    const at = end + Math.max(0, space.get(other.id) ?? 0);
    moved.set(other.id, at);
    end = at + other.duration;
  }
  return { ...project, clips: project.clips.map((other) => ({ ...other, start: moved.get(other.id) ?? other.start })) };
}
