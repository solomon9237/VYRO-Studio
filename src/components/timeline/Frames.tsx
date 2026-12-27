import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { isTimed, sourceAt } from '../../core/source.ts';
import { toSeconds } from '../../core/time.ts';
import type { PictureClipLike } from '../../core/transitions.ts';
import { STRIP_COLUMNS } from '../../engine/media/filmstrip.ts';
import type { Filmstrip } from '../../engine/media/filmstrip.ts';
import { pixelsToTicks, ticksToPixels } from './geometry.ts';
import type { VisibleRange } from './useVisibleRange.ts';

interface FramesProps {
  clip: PictureClipLike;
  strip: Filmstrip | undefined;
  thumbnailUrl: string | null;
  /** Height of the clip, and so the width of each square picture. */
  size: number;
  zoom: number;
  range: VisibleRange;
}

/** The clip's own pictures along its length. Only those near the screen are made. */
export const Frames = memo(function Frames({ clip, strip, thumbnailUrl, size, zoom, range }: FramesProps) {
  if (!strip && !thumbnailUrl) return null;
  const left = ticksToPixels(clip.start, zoom);
  const width = ticksToPixels(clip.duration, zoom);
  const first = Math.max(0, Math.floor((range.from - left) / size));
  const last = Math.min(Math.ceil(width / size), Math.ceil((range.to - left) / size));
  const cells: ReactNode[] = [];
  for (let i = first; i < last; i += 1) {
    let style: CSSProperties = { backgroundImage: `url(${thumbnailUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' };
    if (strip && isTimed(clip)) {
      const seconds = toSeconds(sourceAt(clip, clip.start + pixelsToTicks((i + 0.5) * size, zoom), 1));
      const index = Math.min(strip.count - 1, Math.max(0, Math.floor(seconds / strip.step)));
      style = {
        backgroundImage: `url(${strip.image})`,
        backgroundSize: `${STRIP_COLUMNS * size}px auto`,
        backgroundPosition: `${-(index % STRIP_COLUMNS) * size}px ${-Math.floor(index / STRIP_COLUMNS) * size}px`,
      };
    }
    cells.push(<span key={i} className="absolute top-0" style={{ left: i * size, width: size, height: size, ...style }} />);
  }
  return <span aria-hidden className="absolute inset-0">{cells}</span>;
});
