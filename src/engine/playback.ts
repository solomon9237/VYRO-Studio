import { projectDuration } from '../core/operations.ts';
import { floorToFrame, snapToFrame, ticksPerFrame, TICKS_PER_SECOND } from '../core/time.ts';
import { createStore } from '../store/createStore.ts';
import { editor, getProject } from '../store/editor.ts';
import { library } from '../store/library.ts';
import { allowSound, applyMute, mediaReady, syncMedia } from './media/mediaEngine.ts';

/**
 * Kept apart from the editor store because it changes up to 60 times a second.
 * The canvas and playhead subscribe directly instead of re-rendering React.
 */
export const playback = createStore({
  tick: 0,
  /** The user pressed play. */
  playing: false,
  /** The clock is running. False for a moment after pressing play, while media loads. */
  rolling: false,
});

let request = 0;
/** Changes whenever playback stops, so a start still waiting for media knows it was cancelled. */
let run = 0;
const START_WAIT_MS = 1500;

export function pause(): void {
  run += 1;
  cancelAnimationFrame(request);
  if (playback.get().playing) playback.set({ playing: false, rolling: false });
}

export function seek(tick: number): void {
  pause();
  playback.set({ tick: Math.max(0, snapToFrame(tick, getProject().frameRate)) });
}

export const stepFrames = (count: number): void =>
  seek(playback.get().tick + count * ticksPerFrame(getProject().frameRate));

export async function play(): Promise<void> {
  const duration = projectDuration(getProject());
  if (duration === 0 || playback.get().playing) return;
  const from = playback.get().tick >= duration - ticksPerFrame(getProject().frameRate) ? 0 : playback.get().tick;
  allowSound(getProject());
  if (from !== playback.get().tick) playback.set({ tick: from });
  playback.set({ playing: true });

  // The clock starts once the first pictures are ready, so the opening is not skipped.
  const thisRun = run;
  await mediaReady(getProject(), from, START_WAIT_MS);
  if (run !== thisRun) return;
  const startedAt = performance.now();
  playback.set({ rolling: true });

  const advance = (now: number) => {
    const project = getProject();
    const end = projectDuration(project);
    // Position comes from the clock, not a frame count, so a slow device skips frames instead of running slow.
    const elapsed = (Math.max(0, now - startedAt) / 1000) * TICKS_PER_SECOND;
    const tick = floorToFrame(from + elapsed, project.frameRate);
    if (tick >= end) {
      playback.set({ tick: Math.max(0, end - ticksPerFrame(project.frameRate)), playing: false, rolling: false });
      return;
    }
    if (tick !== playback.get().tick) playback.set({ tick });
    request = requestAnimationFrame(advance);
  };
  request = requestAnimationFrame(advance);
}

export const togglePlay = (): void => (playback.get().playing ? pause() : void play());

/** Connects the media elements to the playhead, the project and the library. */
export function startMedia(): void {
  const sync = () => syncMedia(getProject(), playback.get().tick, playback.get().rolling);
  playback.subscribe(sync);
  library.subscribe(sync);
  let seen = getProject();
  editor.subscribe(() => {
    if (getProject() === seen) return;
    seen = getProject();
    sync();
    applyMute(seen);
  });
  // A hidden tab stops the clock but not the sound.
  document.addEventListener('visibilitychange', () => document.hidden && pause());
  sync();
}
