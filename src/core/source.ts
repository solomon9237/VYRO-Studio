import type { AudioClip, Clip, ColorAdjust, Crop, VideoClip } from '../types/project.ts';

/** Clips that play through a file, as opposed to text and still images. */
export type TimedClip = VideoClip | AudioClip;
export const isTimed = (clip: Clip): clip is TimedClip => clip.kind === 'video' || clip.kind === 'audio';

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const NO_CROP: Crop = { left: 0, top: 0, right: 0, bottom: 0 };
export const NEUTRAL_COLOR: ColorAdjust = { brightness: 0, contrast: 0, saturation: 0 };

export const isNeutral = (color: ColorAdjust): boolean => !color.brightness && !color.contrast && !color.saturation;
export const isReversed = (clip: Clip): boolean => clip.kind === 'video' && clip.reversed;

/** The moment in the file, in ticks, shown at this moment of the project. `frame` is one project frame. */
export function sourceAt(clip: TimedClip, tick: number, frame: number): number {
  const played = Math.max(0, tick - clip.start) * clip.speed;
  if (!isReversed(clip)) return clip.sourceStart + played;
  return Math.max(clip.sourceStart, clip.sourceStart + clip.duration * clip.speed - frame * clip.speed - played);
}

/** How loud a clip is at this moment, including its fades. Shared by preview, waveform and export. */
export function gainAt(clip: TimedClip, tick: number): number {
  if (isReversed(clip)) return 0;
  const into = Math.max(0, tick - clip.start);
  const left = Math.max(0, clip.duration - into);
  const rise = clip.fadeIn > 0 ? Math.min(1, into / clip.fadeIn) : 1;
  const fall = clip.fadeOut > 0 ? Math.min(1, left / clip.fadeOut) : 1;
  return clip.volume * rise * fall;
}

/** The size of what is left after cropping. */
export function croppedSize(size: { width: number; height: number }, crop: Crop): { width: number; height: number } {
  return { width: size.width * (1 - crop.left - crop.right), height: size.height * (1 - crop.top - crop.bottom) };
}

/** The largest centred crop with this shape, such as 9 / 16. */
export function cropToAspect(size: { width: number; height: number }, aspect: number): Crop {
  const current = size.width / size.height;
  const side = current > aspect ? (1 - aspect / current) / 2 : 0;
  const end = current < aspect ? (1 - current / aspect) / 2 : 0;
  return { left: side, right: side, top: end, bottom: end };
}
