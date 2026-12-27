import type { Clip, ClipAnimation, Filter, Keyframe, Project, TransitionKind } from '../types/project.ts';
import { addMediaClip, findAsset, findClip, mainEnd } from './operations.ts';
import { isPicture, isTimed } from './source.ts';
import { snapToFrame, ticksPerFrame, TICKS_PER_SECOND } from './time.ts';

/** One picture of a sequence. Times are in seconds. */
export interface Shot {
  assetId: string;
  from?: number;
  length: number;
  transition?: TransitionKind;
  scale?: number;
  /** Slowly grows from `scale` by this much. */
  push?: number;
  animation?: Partial<ClipAnimation>;
  filter?: Filter;
  silent?: boolean;
}

const JOIN_SECONDS = 0.4;

/** Adds shots one after another to the main video. A shot longer than its file is shortened. */
export function addShots(project: Project, shots: Shot[]): Project {
  let result = project;
  for (const shot of shots) {
    const asset = findAsset(result, shot.assetId);
    if (!asset || asset.kind === 'audio') continue;
    const added = addMediaClip(result, mainEnd(result), asset.id);
    const clip = added && findClip(added.project, added.clipId);
    if (!added || !clip || !isPicture(clip)) continue;

    const frame = ticksPerFrame(project.frameRate);
    const wanted = Math.max(frame, snapToFrame(shot.length * TICKS_PER_SECOND, project.frameRate));
    const duration = asset.kind === 'video' ? Math.min(wanted, clip.duration) : wanted;
    const latest = isTimed(clip) ? clip.duration - duration : 0;
    const sourceStart = Math.min(latest, snapToFrame((shot.from ?? 0) * TICKS_PER_SECOND, project.frameRate));
    const transform = { ...clip.transform, scale: shot.scale ?? 1 };
    const keyframes: Keyframe[] = shot.push
      ? [{ ...transform, at: 0 }, { ...transform, scale: transform.scale * (1 + shot.push), at: duration - frame }]
      : [];
    const next = {
      ...clip,
      duration,
      transform,
      keyframes,
      filter: shot.filter ?? clip.filter,
      animation: { ...clip.animation, ...shot.animation },
      transition: shot.transition ? { kind: shot.transition, duration: Math.round(JOIN_SECONDS * TICKS_PER_SECOND) } : null,
      ...(isTimed(clip) && { sourceStart, volume: shot.silent ? 0 : 1 }),
    } as Clip;
    result = { ...added.project, clips: added.project.clips.map((other) => (other.id === clip.id ? next : other)) };
  }
  return result;
}

/** Ends the music with the video, fading out. */
export function fitMusic(project: Project): Project {
  const end = mainEnd(project);
  if (end === 0) return project;
  return {
    ...project,
    clips: project.clips
      .filter((clip) => clip.kind !== 'audio' || clip.start < end)
      .map((clip) => {
        if (clip.kind !== 'audio' || clip.start + clip.duration <= end) return clip;
        const duration = end - clip.start;
        return { ...clip, duration, fadeOut: Math.min(duration, TICKS_PER_SECOND) };
      }),
  };
}

/** Takes everything off the timeline and keeps the files. */
export const cleared = (project: Project, keepSound = false): Project =>
  ({ ...project, clips: keepSound ? project.clips.filter((clip) => clip.kind === 'audio') : [] });
