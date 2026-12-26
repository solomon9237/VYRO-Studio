import { memo } from 'react';
import { gainAt } from '../../core/source.ts';
import type { TimedClip } from '../../core/source.ts';
import { toSeconds } from '../../core/time.ts';
import { PEAKS_PER_SECOND } from '../../engine/audio/peaks.ts';

/** More detail than this cannot be seen, however long the clip is. */
const MAX_POINTS = 1200;

/** Drawn at the level it will be heard, so volume and fades are visible. */
export const Waveform = memo(function Waveform({ clip, peaks }: { clip: TimedClip; peaks: Uint8Array }) {
  const from = toSeconds(clip.sourceStart) * PEAKS_PER_SECOND;
  const span = toSeconds(clip.duration * clip.speed) * PEAKS_PER_SECOND;
  const count = Math.max(2, Math.min(MAX_POINTS, Math.round(span)));
  const heights = Array.from({ length: count }, (_, i) => {
    let loudest = 0;
    const end = from + ((i + 1) / count) * span;
    for (let p = Math.floor(from + (i / count) * span); p < end; p += 1) loudest = Math.max(loudest, peaks[p] ?? 0);
    const level = (loudest / 255) * gainAt(clip, clip.start + ((i + 0.5) / count) * clip.duration);
    // Hearing is not linear. The curve keeps speech visible beside loud music.
    return Math.min(1, level) ** 0.6;
  });
  const top = heights.map((height, i) => `${i},${(50 - height * 46).toFixed(1)}`);
  const bottom = heights.map((height, i) => `${i},${(50 + height * 46).toFixed(1)}`).reverse();
  return (
    <svg aria-hidden viewBox={`0 0 ${count - 1} 100`} preserveAspectRatio="none" className={`pointer-events-none absolute inset-x-0 bottom-0 w-full fill-ink/45 ${clip.kind === 'audio' ? 'h-full' : 'h-1/2'}`}>
      <polygon points={[...top, ...bottom].join(' ')} />
    </svg>
  );
});
