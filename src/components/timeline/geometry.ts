import type { RefObject } from 'react';
import { TICKS_PER_SECOND } from '../../core/time.ts';

export const MIN_ZOOM = 4;
export const MAX_ZOOM = 400;
export const RULER_HEIGHT = 28;

export const ticksToPixels = (ticks: number, zoom: number): number => (ticks / TICKS_PER_SECOND) * zoom;
export const pixelsToTicks = (pixels: number, zoom: number): number => (pixels / zoom) * TICKS_PER_SECOND;
export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** Seconds between labels, chosen so labels never collide. */
export const rulerStep = (zoom: number): number => STEPS.find((step) => step * zoom >= 64) ?? 600;

/** Where one track is drawn, measured from the top of the timeline. */
export interface RowBox {
  trackId: string;
  top: number;
  height: number;
}

/** The scrolling timeline, shared by everything that turns a pointer position into a place on it. */
export interface Surface {
  scroller: RefObject<HTMLDivElement | null>;
  content: RefObject<HTMLDivElement | null>;
  /** Pixels from the left of the content to time zero. */
  origin: number;
  /** Width of anything fixed over the left side. */
  gutter: number;
  rows: RowBox[];
  zoom: number;
}

/** Edges closer than this, in pixels, snap together. */
export const SNAP_DISTANCE = 10;

/** The time and track under a point on screen. */
export function locate({ content, origin, rows, zoom }: Surface, x: number, y: number): { tick: number; trackId: string | null } {
  const box = content.current?.getBoundingClientRect();
  if (!box) return { tick: 0, trackId: null };
  const down = y - box.top;
  return {
    tick: pixelsToTicks(x - box.left - origin, zoom),
    trackId: rows.find((row) => down >= row.top && down < row.top + row.height)?.trackId ?? null,
  };
}

const EDGE = 36;
const MAX_SPEED = 14;
const push = (distance: number): number => Math.min(1, Math.max(0, (EDGE - distance) / EDGE)) * MAX_SPEED;

/** Scrolls while the pointer is held near a side. Returns whether anything moved. */
export function scrollAtEdges({ scroller, gutter }: Surface, x: number, y: number): boolean {
  const box = scroller.current;
  if (!box) return false;
  const view = box.getBoundingClientRect();
  const { scrollLeft, scrollTop } = box;
  box.scrollLeft += push(view.right - x) - push(x - view.left - gutter);
  box.scrollTop += push(view.bottom - y) - push(y - view.top - RULER_HEIGHT);
  return box.scrollLeft !== scrollLeft || box.scrollTop !== scrollTop;
}
