import { TICKS_PER_SECOND } from '../../core/time.ts';

export const MIN_ZOOM = 4;
export const MAX_ZOOM = 400;
export const RULER_HEIGHT = 28;
export const TRACK_HEIGHT = 46;

export const ticksToPixels = (ticks: number, zoom: number): number => (ticks / TICKS_PER_SECOND) * zoom;
export const pixelsToTicks = (pixels: number, zoom: number): number => (pixels / zoom) * TICKS_PER_SECOND;
export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** Seconds between labels, chosen so labels never collide. */
export const rulerStep = (zoom: number): number => STEPS.find((step) => step * zoom >= 64) ?? 600;
