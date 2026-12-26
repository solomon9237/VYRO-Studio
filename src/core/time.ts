import type { FrameRate } from '../types/project.ts';

/**
 * 600 ticks per second divides evenly by 24, 25, 30 and 60, so every frame
 * boundary is a whole number and clips never drift apart by rounding.
 */
export const TICKS_PER_SECOND = 600;

export const ticksPerFrame = (fps: FrameRate): number => TICKS_PER_SECOND / fps;
export const toSeconds = (ticks: number): number => ticks / TICKS_PER_SECOND;

/** Nearest frame boundary. Used when an edit lands between frames. */
export function snapToFrame(ticks: number, fps: FrameRate): number {
  const frame = ticksPerFrame(fps);
  return Math.round(ticks / frame) * frame;
}

/** The frame on screen at this moment. Used for display and playback. */
export function floorToFrame(ticks: number, fps: FrameRate): number {
  const frame = ticksPerFrame(fps);
  return Math.floor(ticks / frame) * frame;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** mm:ss:ff, with hours in front once a project needs them. */
export function formatTimecode(ticks: number, fps: FrameRate): string {
  const totalFrames = Math.floor(ticks / ticksPerFrame(fps));
  const totalSeconds = Math.floor(totalFrames / fps);
  const hours = Math.floor(totalSeconds / 3600);
  const tail = `${pad(Math.floor(totalSeconds / 60) % 60)}:${pad(totalSeconds % 60)}:${pad(totalFrames % fps)}`;
  return hours > 0 ? `${hours}:${tail}` : tail;
}

/** m:ss, for ruler labels. */
export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${pad(Math.floor(seconds % 60))}`;
}
