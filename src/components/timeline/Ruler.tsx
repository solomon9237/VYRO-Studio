import { useEffect, useRef } from 'react';
import type { PointerEvent, RefObject } from 'react';
import { formatClock } from '../../core/time.ts';
import { seek } from '../../engine/playback.ts';
import { pixelsToTicks, RULER_HEIGHT, rulerStep } from './geometry.ts';

interface RulerProps {
  scroller: RefObject<HTMLDivElement | null>;
  /** Pixels from the left of the content to time zero. */
  origin: number;
  /** Width of anything fixed over the left side. */
  gutter: number;
  width: number;
  zoom: number;
  /** Where the timeline slides under a fixed playhead, a drag here scrolls it like anywhere else. */
  scrub: boolean;
}

/** Only the visible part is drawn, so an hour-long project costs the same as a short one. */
export function Ruler({ scroller, origin, gutter, width: total, zoom, scrub }: RulerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = scroller.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !box || !ctx) return;

    const draw = () => {
      const width = Math.max(1, box.clientWidth - gutter);
      const ratio = devicePixelRatio;
      // Setting the size clears and rebuilds the canvas, which is too slow to do on every scroll.
      if (canvas.width !== Math.round(width * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(RULER_HEIGHT * ratio);
        canvas.style.width = `${width}px`;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, RULER_HEIGHT);
      ctx.font = '11px "Fira Sans", sans-serif';
      ctx.fillStyle = '#b0a99b';
      ctx.textAlign = scrub ? 'left' : 'center';
      const step = rulerStep(zoom);
      const minor = step / (scrub ? 5 : 2);
      const perStep = Math.round(step / minor);
      // Time at the left edge of what is drawn.
      const shift = origin - gutter - box.scrollLeft;
      for (let i = Math.max(0, Math.floor(-shift / zoom / minor)); i * minor * zoom + shift < width + 30; i += 1) {
        const x = Math.round(i * minor * zoom + shift);
        const major = i % perStep === 0;
        ctx.globalAlpha = major ? 0.9 : 0.4;
        if (scrub) {
          ctx.fillRect(x, RULER_HEIGHT - (major ? 9 : 5), 1, major ? 9 : 5);
          if (major) ctx.fillText(formatClock(i * minor), x + 4, 13);
        } else if (major) ctx.fillText(formatClock(i * minor), x, 18);
        else ctx.fillRect(x - 1, 13, 2, 2);
      }
    };
    draw();
    void document.fonts.ready.then(draw);
    const observer = new ResizeObserver(draw);
    observer.observe(box);
    box.addEventListener('scroll', draw, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll', draw);
    };
  }, [scroller, origin, gutter, zoom, scrub]);

  const moveTo = (event: PointerEvent<HTMLDivElement>) =>
    seek(pixelsToTicks(event.clientX - event.currentTarget.getBoundingClientRect().left, zoom));

  const canvas = <canvas ref={canvasRef} aria-hidden className="pointer-events-none sticky block" style={{ left: gutter, height: RULER_HEIGHT }} />;
  if (!scrub) return <div style={{ width: total, height: RULER_HEIGHT }}>{canvas}</div>;
  return (
    <div
      aria-label="Time ruler. Drag to move the playhead"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); moveTo(event); }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && moveTo(event)}
      className="cursor-col-resize touch-none bg-panel"
      style={{ width: total, height: RULER_HEIGHT }}
    >
      {canvas}
    </div>
  );
}
