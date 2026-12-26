import type { Clip, ImageClip, Project, TransitionKind, VideoClip } from '../types/project.ts';
import { isPicture } from './source.ts';
import { floorToFrame } from './time.ts';

export type PictureClipLike = VideoClip | ImageClip;

/** A transition that is really happening: two pictures that touch, and the time it covers. */
export interface Join {
  from: PictureClipLike;
  to: PictureClipLike;
  kind: TransitionKind;
  start: number;
  end: number;
}

/** The picture clip that ends exactly where this one starts, on the same track. */
export function clipBefore(project: Project, clip: Clip): PictureClipLike | undefined {
  if (!isPicture(clip)) return undefined;
  return project.clips.filter(isPicture).find((other) => other.trackId === clip.trackId && other.start + other.duration === clip.start);
}

export function clipAfter(project: Project, clip: Clip): PictureClipLike | undefined {
  if (!isPicture(clip)) return undefined;
  return project.clips.filter(isPicture).find((other) => other.trackId === clip.trackId && other.start === clip.start + clip.duration);
}

// Projects are never changed in place, so an answer stays right for as long as the project exists.
const known = new WeakMap<Project, Join[]>();

/** Every transition in the project. Half of each falls on either side of its cut. */
export function joinsOf(project: Project): Join[] {
  const cached = known.get(project);
  if (cached) return cached;
  const joins: Join[] = [];
  for (const to of project.clips) {
    if (!isPicture(to) || !to.transition) continue;
    const from = clipBefore(project, to);
    if (!from) continue;
    // No longer than either clip, so two transitions on one clip cannot meet.
    const half = floorToFrame(Math.min(to.transition.duration, from.duration, to.duration) / 2, project.frameRate);
    if (half > 0) joins.push({ from, to, kind: to.transition.kind, start: to.start - half, end: to.start + half });
  }
  known.set(project, joins);
  return joins;
}

/** When a clip is on screen, including the parts of transitions that reach past its ends. */
export function spanOf(project: Project, clip: Clip): { from: number; to: number } {
  const joins = joinsOf(project);
  return {
    from: joins.find((join) => join.to.id === clip.id)?.start ?? clip.start,
    to: joins.find((join) => join.from.id === clip.id)?.end ?? clip.start + clip.duration,
  };
}

/** The cut the transitions panel should change: the one before the selected clip, or else the one after it. */
export function transitionTarget(project: Project, selectedId: string | null): { clipId: string } | { reason: string } {
  const clip = project.clips.find((other) => other.id === selectedId);
  if (!clip || !isPicture(clip)) return { reason: 'Select a video or image clip that touches another one.' };
  if (clipBefore(project, clip)) return { clipId: clip.id };
  const next = clipAfter(project, clip);
  return next ? { clipId: next.id } : { reason: 'This clip does not touch another one. Move two clips together on the same track first.' };
}
