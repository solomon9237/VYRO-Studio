import { RotateCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { ui } from '../../store/ui.ts';
import { refresh } from '../../update.ts';

/** How far the circle has to come down before letting go refreshes. */
const ENOUGH = 64;
const FURTHEST = 96;
const HIDDEN = -52;

/** Dragging the page down from its top reloads the site. The app scrolls inside itself, so browsers do not offer this. */
export function PullToRefresh({ area }: { area: RefObject<HTMLElement | null> }) {
  const circle = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const page = area.current;
    const mark = circle.current;
    if (!page || !mark) return;
    let start: { x: number; y: number } | null = null;
    let pull = 0;
    let running = false;

    const place = (distance: number, smooth: boolean) => {
      mark.style.transition = smooth ? 'transform 200ms ease-out' : 'none';
      mark.style.transform = `translate(-50%, ${HIDDEN + distance * 1.2}px) rotate(${distance * 3}deg)`;
      mark.style.opacity = distance > 0 ? String(Math.min(1, 0.35 + distance / ENOUGH)) : '0';
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      start = !running && !ui.get().starting && event.touches.length === 1 && touch && page.scrollTop <= 0 ? { x: touch.clientX, y: touch.clientY } : null;
      pull = 0;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      const down = touch.clientY - start.y;
      // Any other direction is ordinary scrolling, or the row of recent projects.
      if (pull === 0 && (event.touches.length > 1 || down < 0 || Math.abs(touch.clientX - start.x) > down)) {
        if (Math.abs(down) + Math.abs(touch.clientX - start.x) > 6) start = null;
        return;
      }
      if (event.cancelable) event.preventDefault();
      pull = Math.min(FURTHEST, Math.max(0, down) * 0.5);
      place(pull, false);
    };
    const onEnd = (event: TouchEvent) => {
      const enough = start !== null && pull >= ENOUGH && event.type === 'touchend';
      start = null;
      if (pull === 0) return;
      pull = 0;
      if (!enough) return place(0, true);
      running = true;
      place(ENOUGH, true);
      setBusy(true);
      void refresh().then((ok) => {
        if (ok) return;
        running = false;
        setBusy(false);
        place(0, true);
        ui.set({ problem: 'The page could not be refreshed. Check your connection and try again.' });
      });
    };
    page.addEventListener('touchstart', onStart, { passive: true });
    page.addEventListener('touchmove', onMove, { passive: false });
    page.addEventListener('touchend', onEnd);
    page.addEventListener('touchcancel', onEnd);
    return () => {
      page.removeEventListener('touchstart', onStart);
      page.removeEventListener('touchmove', onMove);
      page.removeEventListener('touchend', onEnd);
      page.removeEventListener('touchcancel', onEnd);
    };
  }, [area]);

  return (
    <div ref={circle} role={busy ? 'status' : undefined} aria-label={busy ? 'Refreshing' : undefined} className="pointer-events-none absolute top-0 left-1/2 z-20 grid size-11 place-items-center rounded-full bg-panel text-gold opacity-0 shadow-[0_2px_10px_rgb(0_0_0/0.25)]">
      <RotateCw size={22} aria-hidden className={busy ? 'animate-spin' : ''} />
    </div>
  );
}
