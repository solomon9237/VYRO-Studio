import type { AnimationKind, AudioClip, Clip, ClipAnimation, Effects, Filter, Keyframe, TextClip, Transform } from '../types/project.ts';

export type VisibleClip = Exclude<Clip, AudioClip>;

export const CENTRED: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
export const NO_ANIMATION: ClipAnimation = { in: 'none', inTicks: 300, out: 'none', outTicks: 300 };
export const NO_FILTER: Filter = { id: 'none', strength: 100 };
export const NO_EFFECTS: Effects = { blur: 0, sharpen: 0, vignette: 0, smooth: 0 };
export const PLAIN_TEXT: Pick<TextClip, 'font' | 'background' | 'outline' | 'shadow' | 'reveal' | 'accent' | 'caption'> = {
  font: 'fira', background: null, outline: null, shadow: false, reveal: 'none', accent: '#ffd34d', caption: false,
};

const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount;

/** Position, size, rotation and opacity at this moment, moving steadily between keyframes. */
export function transformAt(clip: VisibleClip, tick: number): Transform {
  const { keyframes } = clip;
  const at = tick - clip.start;
  const next = keyframes.findIndex((keyframe) => keyframe.at > at);
  const before = next === -1 ? keyframes.at(-1) : keyframes[next - 1];
  const after = next === -1 ? undefined : keyframes[next];
  const only = before ?? after;
  if (!only) return clip.transform;
  if (!before || !after) return withoutTime(only);
  const amount = (at - before.at) / (after.at - before.at);
  return {
    x: mix(before.x, after.x, amount),
    y: mix(before.y, after.y, amount),
    scale: mix(before.scale, after.scale, amount),
    rotation: mix(before.rotation, after.rotation, amount),
    opacity: mix(before.opacity, after.opacity, amount),
  };
}

export const withoutTime = ({ x, y, scale, rotation, opacity }: Keyframe): Transform => ({ x, y, scale, rotation, opacity });

const DISTANCE = 0.3;

/** Applies an entrance at `progress`, from 0 (not here yet) to 1 (in place). Exits run it backwards. */
function enter(base: Transform, kind: AnimationKind, progress: number): Transform {
  if (kind === 'none' || progress >= 1) return base;
  const p = Math.max(0, progress);
  const eased = 1 - (1 - p) ** 3;
  const away = (1 - eased) * DISTANCE;
  const opacity = base.opacity * Math.min(1, p * 1.5);
  switch (kind) {
    case 'fade': return { ...base, opacity: base.opacity * p };
    case 'zoom': return { ...base, opacity, scale: base.scale * mix(0.5, 1, eased) };
    // Overshoots a little, then settles.
    case 'pop': return { ...base, opacity: base.opacity * Math.min(1, p * 4), scale: base.scale * Math.max(0, 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2) };
    case 'slide-up': return { ...base, opacity, y: base.y + away };
    case 'slide-down': return { ...base, opacity, y: base.y - away };
    case 'slide-left': return { ...base, opacity, x: base.x + away };
    case 'slide-right': return { ...base, opacity, x: base.x - away };
  }
}

/** Where a clip really is at this moment, with its entrance and exit. A transition replaces the one at its end. */
export function motionAt(clip: VisibleClip, tick: number, skip: { in?: boolean; out?: boolean } = {}): Transform {
  const { animation } = clip;
  let motion = transformAt(clip, tick);
  if (!skip.in) motion = enter(motion, animation.in, (tick - clip.start) / Math.min(animation.inTicks, clip.duration));
  if (!skip.out) motion = enter(motion, animation.out, (clip.start + clip.duration - tick) / Math.min(animation.outTicks, clip.duration));
  return motion;
}
