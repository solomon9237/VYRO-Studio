import { useEffect, useRef } from 'react';
import type { PointerEvent, RefObject } from 'react';
import { formatClock } from '../../core/time.ts';
import { seek } from '../../engine/playback.ts';
import { pixelsToTicks, RULER_HEIGHT, rulerStep } from './geometry.ts';

interface RulerProps {
  scroller: RefObject<HTMLDivElement | null>;
  headerWidth: number;
  contentWidth: number;
  zoom: number;
}

/** Only the visible part is drawn, so an hour-long project costs the same as a short one. */
export function Ruler({ scroller, headerWidth, contentWidth, zoom }: RulerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = scroller.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !box || !ctx) return;

    const draw = () => {
      const width = Math.max(1, box.clientWidth - headerWidth);
      const ratio = devicePixelRatio;
      canvas.width = width * ratio;
      canvas.height = RULER_HEIGHT * ratio;
      canvas.style.width = `${width}px`;
      ctx.scale(ratio, ratio);
      ctx.font = '11px "Fira Sans", sans-serif';
      ctx.fillStyle = '#b0a99b';
      const step = rulerStep(zoom);
      const minor = step / 5;
      for (let i = Math.floor(box.scrollLeft / zoom / minor); i * minor * zoom < box.scrollLeft + width; i += 1) {
        const x = Math.round(i * minor * zoom - box.scrollLeft);
        const major = i % 5 === 0;
        ctx.globalAlpha = major ? 0.9 : 0.35;
        ctx.fillRect(x, RULER_HEIGHT - (major ? 9 : 5), 1, major ? 9 : 5);
        if (major) ctx.fillText(formatClock(i * minor), x + 4, 13);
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
  }, [scroller, headerWidth, zoom]);

  const scrub = (event: PointerEvent<HTMLDivElement>) =>
    seek(pixelsToTicks(event.clientX - event.currentTarget.getBoundingClientRect().left, zoom));

  return (
    <div
      aria-label="Time ruler. Drag to move the playhead"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); scrub(event); }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && scrub(event)}
      className="cursor-col-resize touch-none bg-panel"
      style={{ width: contentWidth, height: RULER_HEIGHT }}
    >
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none sticky block" style={{ left: headerWidth, height: RULER_HEIGHT }} />
    </div>
  );
}
