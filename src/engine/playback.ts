import { projectDuration } from '../core/operations.ts';
import { floorToFrame, snapToFrame, ticksPerFrame, TICKS_PER_SECOND } from '../core/time.ts';
import { createStore } from '../store/createStore.ts';
import { getProject } from '../store/editor.ts';

/**
 * Kept apart from the editor store because it changes up to 60 times a second.
 * The canvas and playhead subscribe directly instead of re-rendering React.
 */
export const playback = createStore({ tick: 0, playing: false });

let request = 0;

export function pause(): void {
  cancelAnimationFrame(request);
  if (playback.get().playing) playback.set({ playing: false });
}

export function seek(tick: number): void {
  pause();
  playback.set({ tick: Math.max(0, snapToFrame(tick, getProject().frameRate)) });
}

export const stepFrames = (count: number): void =>
  seek(playback.get().tick + count * ticksPerFrame(getProject().frameRate));

export function play(): void {
  const duration = projectDuration(getProject());
  if (duration === 0 || playback.get().playing) return;
  const from = playback.get().tick >= duration - ticksPerFrame(getProject().frameRate) ? 0 : playback.get().tick;
  const startedAt = performance.now();
  playback.set({ tick: from, playing: true });

  const advance = (now: number) => {
    const project = getProject();
    const end = projectDuration(project);
    // Position comes from the clock, not a frame count, so a slow device skips frames instead of running slow.
    const elapsed = (Math.max(0, now - startedAt) / 1000) * TICKS_PER_SECOND;
    const tick = floorToFrame(from + elapsed, project.frameRate);
    if (tick >= end) {
      playback.set({ tick: Math.max(0, end - ticksPerFrame(project.frameRate)), playing: false });
      return;
    }
    if (tick !== playback.get().tick) playback.set({ tick });
    request = requestAnimationFrame(advance);
  };
  request = requestAnimationFrame(advance);
}

export const togglePlay = (): void => (playback.get().playing ? pause() : play());
