import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/** The stretch of timeline on screen, in pixels from time zero. */
export interface VisibleRange {
  from: number;
  to: number;
}

const CHUNK = 500;

/** Changes only every few hundred pixels, so scrolling does not redraw every clip. */
export function useVisibleRange(scroller: RefObject<HTMLDivElement | null>, origin: number): VisibleRange {
  const [range, setRange] = useState<VisibleRange>({ from: 0, to: 0 });
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const update = () => {
      const left = box.scrollLeft - origin;
      const from = Math.floor(left / CHUNK) * CHUNK - CHUNK;
      const to = Math.ceil((left + box.clientWidth) / CHUNK) * CHUNK + CHUNK;
      setRange((old) => (old.from === from && old.to === to ? old : { from, to }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    box.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll', update);
    };
  }, [scroller, origin]);
  return range;
}
