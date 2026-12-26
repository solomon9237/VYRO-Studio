import type { AudioClip, Clip, ColorAdjust, Crop, ImageClip, MediaClip, VideoClip } from '../types/project.ts';

/** Clips that play through a file, as opposed to text and still images. */
export type TimedClip = VideoClip | AudioClip;
export const isTimed = (clip: Clip): clip is TimedClip => clip.kind === 'video' || clip.kind === 'audio';

/** Clips made from an imported file, as opposed to text and stickers. */
export const hasFile = (clip: Clip): clip is MediaClip => 'mediaId' in clip;
export const isPicture = (clip: Clip): clip is VideoClip | ImageClip => clip.kind === 'video' || clip.kind === 'image';

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const NO_CROP: Crop = { left: 0, top: 0, right: 0, bottom: 0 };
export const NEUTRAL_COLOR: ColorAdjust = { brightness: 0, contrast: 0, saturation: 0 };

export const isReversed = (clip: Clip): boolean => clip.kind === 'video' && clip.reversed;

/**
 * The moment in the file, in ticks, shown at this moment of the project. `frame` is one
 * project frame and `length` is the length of the file. Transitions ask for moments just
 * outside the clip. When the file has nothing there, its first or last picture is held.
 */
export function sourceMoment(clip: TimedClip, tick: number, frame: number, length: number): { at: number; held: boolean } {
  const played = (tick - clip.start) * clip.speed;
  const wanted = isReversed(clip)
    ? clip.sourceStart + (clip.duration - frame) * clip.speed - played
    : clip.sourceStart + played;
  const at = Math.min(Math.max(0, length - frame), Math.max(0, wanted));
  return { at, held: at !== wanted };
}

export const sourceAt = (clip: TimedClip, tick: number, frame: number): number => sourceMoment(clip, tick, frame, Infinity).at;

/** How loud a clip is at this moment, including its fades. Shared by preview, waveform and export. */
export function gainAt(clip: TimedClip, tick: number): number {
  if (isReversed(clip) || tick < clip.start || tick >= clip.start + clip.duration) return 0;
  const into = tick - clip.start;
  const left = clip.duration - into;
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
