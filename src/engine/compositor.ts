import { FONTS } from '../core/fonts.ts';
import { croppedSize } from '../core/source.ts';
import { joinsOf } from '../core/transitions.ts';
import type { Join, PictureClipLike } from '../core/transitions.ts';
import { motionAt } from '../core/visual.ts';
import type { VisibleClip } from '../core/visual.ts';
import type { Clip, MediaAsset, Project, StickerClip } from '../types/project.ts';
import { drawText } from './drawText.ts';
import { applyLook, isPlain } from './effects/lookPass.ts';
import { EMOJI_FONT, LOGO_PATH, LOGO_SYMBOL, SHAPES } from './stickers.ts';

export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Supplies the current picture for a video or image clip, or null if it is not ready. */
export type PictureSource = (clip: Clip) => CanvasImageSource | null;

/** Changes a transition makes to a clip for one frame. dx and dy are fractions of the canvas. */
interface Shift {
  opacity?: number;
  dx?: number;
  zoom?: number;
  blur?: number;
  skipIn?: boolean;
  skipOut?: boolean;
}

interface Scene {
  project: Project;
  tick: number;
  picture: PictureSource;
  /** Output size divided by project size. 0.5 is a half-size preview. */
  scale: number;
}

/** Clips on screen at this tick, ordered back to front. */
export function visibleClips(project: Project, tick: number): Clip[] {
  return project.tracks
    .toReversed()
    .filter((track) => !track.hidden && track.kind !== 'audio')
    .flatMap((track) =>
      project.clips.filter((c) => c.trackId === track.id && c.start <= tick && tick < c.start + c.duration),
    );
}

/**
 * Draws one frame. This is the only place that turns a project into pixels:
 * the preview and the export both call it, so they cannot disagree.
 */
export function drawFrame(ctx: Context, project: Project, tick: number, picture: PictureSource, scale = 1): void {
  const { width, height, background } = project.canvas;
  const scene: Scene = { project, tick, picture, scale };
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const joins = joinsOf(project).filter((join) => join.start <= tick && tick < join.end);
  for (const clip of visibleClips(project, tick)) {
    if (clip.kind === 'audio') continue;
    const join = joins.find(({ from, to }) => from.id === clip.id || to.id === clip.id);
    if (join) drawJoin(ctx, scene, join);
    else drawClip(ctx, scene, clip);
  }
}

function drawClip(ctx: Context, { project, tick, picture, scale }: Scene, clip: VisibleClip, shift: Shift = {}): void {
  const { width, height } = project.canvas;
  const motion = motionAt(clip, tick, { in: shift.skipIn, out: shift.skipOut });
  const opacity = motion.opacity * (shift.opacity ?? 1);
  const zoom = motion.scale * (shift.zoom ?? 1);
  if (opacity <= 0 || zoom <= 0) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(width * (0.5 + motion.x + (shift.dx ?? 0)), height * (0.5 + motion.y));
  ctx.rotate((motion.rotation * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  if (clip.kind === 'text') drawText(ctx, clip, width, height, tick, zoom * scale);
  else if (clip.kind === 'sticker') drawSticker(ctx, clip, Math.min(width, height));
  else drawPicture(ctx, project, clip, picture(clip), zoom * scale, shift.blur ?? 0);
  ctx.restore();
}

function drawPicture(ctx: Context, project: Project, clip: PictureClipLike, source: CanvasImageSource | null, pixels: number, extraBlur: number): void {
  const asset = project.media.find((item) => item.id === clip.mediaId);
  if (!source || !asset) return;
  const { crop, color, cutout, filter } = clip;
  const effects = extraBlur ? { ...clip.effects, blur: Math.min(100, clip.effects.blur + extraBlur) } : clip.effects;
  const fit = containSize(croppedSize(asset, crop), project.canvas.width, project.canvas.height);
  // The picture can be smaller than its file, so crop by fraction rather than by pixel.
  const natural = sizeOf(source);
  const visible = croppedSize(natural, crop);
  const look = { color, filter, effects, crop, cutout };
  const detail = Math.min(1, (fit.width * pixels) / visible.width);
  const image = isPlain(look) ? source : applyLook(source, natural, detail, look);
  const { width, height } = sizeOf(image);
  ctx.drawImage(
    image,
    width * crop.left, height * crop.top, width * (1 - crop.left - crop.right), height * (1 - crop.top - crop.bottom),
    -fit.width / 2, -fit.height / 2, fit.width, fit.height,
  );
}

const STICKER_SIZE = 0.35;

function drawSticker(ctx: Context, { symbol, tint }: StickerClip, side: number): void {
  const size = side * STICKER_SIZE;
  const path = symbol === LOGO_SYMBOL ? LOGO_PATH : SHAPES[symbol]?.path;
  if (path) {
    ctx.scale(size / 100, size / 100);
    ctx.translate(-50, -50);
    ctx.fillStyle = tint;
    ctx.fill(new Path2D(path), 'evenodd');
    return;
  }
  ctx.font = `${size * 0.8}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(symbol, 0, 0);
}

const smooth = (p: number): number => p * p * (3 - 2 * p);
let layer: HTMLCanvasElement | null = null;

function drawJoin(ctx: Context, scene: Scene, { from, to, kind, start, end }: Join): void {
  const { width, height } = scene.project.canvas;
  const p = (scene.tick - start) / (end - start);
  const eased = smooth(p);
  const outgoing = (target: Context, shift: Shift) => drawClip(target, scene, from, { ...shift, skipOut: true });
  const incoming = (target: Context, shift: Shift) => drawClip(target, scene, to, { ...shift, skipIn: true });
  const inside = (x: number, w: number, draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, w, height);
    ctx.clip();
    draw();
    ctx.restore();
  };

  switch (kind) {
    case 'fade':
      if (p < 0.5) outgoing(ctx, { opacity: 1 - p * 2 });
      else incoming(ctx, { opacity: p * 2 - 1 });
      break;
    case 'slide':
      outgoing(ctx, { dx: -eased });
      incoming(ctx, { dx: 1 - eased });
      break;
    case 'wipe':
      inside(width * eased, width * (1 - eased), () => outgoing(ctx, {}));
      inside(0, width * eased, () => incoming(ctx, {}));
      break;
    case 'dissolve':
      blend(ctx, scene, eased, (c, opacity) => outgoing(c, { opacity }), (c, opacity) => incoming(c, { opacity }));
      break;
    case 'zoom':
      blend(ctx, scene, eased, (c, opacity) => outgoing(c, { opacity, zoom: 1 + eased * 0.7 }), (c, opacity) => incoming(c, { opacity, zoom: 0.6 + eased * 0.4 }));
      break;
    case 'blur':
      blend(ctx, scene, eased, (c, opacity) => outgoing(c, { opacity, blur: Math.min(1, p * 2) * 70 }), (c, opacity) => incoming(c, { opacity, blur: Math.min(1, (1 - p) * 2) * 70 }));
      break;
  }
}

/** Mixes two pictures by adding their light, so brightness stays even all the way through. */
function blend(ctx: Context, { project, scale }: Scene, amount: number, first: (c: Context, opacity: number) => void, second: (c: Context, opacity: number) => void): void {
  layer ??= document.createElement('canvas');
  layer.width = Math.round(project.canvas.width * scale);
  layer.height = Math.round(project.canvas.height * scale);
  const mixer = layer.getContext('2d');
  if (!mixer) return;
  mixer.setTransform(scale, 0, 0, scale, 0, 0);
  first(mixer, 1 - amount);
  mixer.globalCompositeOperation = 'lighter';
  second(mixer, amount);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

type Size = Pick<MediaAsset, 'width' | 'height'>;

function sizeOf(source: CanvasImageSource): Size {
  if (source instanceof HTMLVideoElement) return { width: source.videoWidth, height: source.videoHeight };
  if (source instanceof HTMLImageElement) return { width: source.naturalWidth, height: source.naturalHeight };
  return { width: Number((source as HTMLCanvasElement).width), height: Number((source as HTMLCanvasElement).height) };
}

/** Largest size that shows the whole picture. This is what a scale of 1 means. */
export function containSize(asset: Size, width: number, height: number): Size {
  const scale = Math.min(width / asset.width, height / asset.height);
  return { width: asset.width * scale, height: asset.height * scale };
}

/** The scale at which the picture covers the canvas with no gaps. */
export function coverScale(asset: Size, width: number, height: number): number {
  const fit = containSize(asset, width, height);
  return Math.max(width / fit.width, height / fit.height);
}

const loaded = new Set<string>();

/** Canvas text silently falls back to another font unless its own is loaded first. Says whether any were new. */
export async function loadFonts(project: Project): Promise<boolean> {
  const needed = project.clips.flatMap((clip) =>
    clip.kind === 'text' ? [`${clip.bold ? 700 : 400} 40px "${FONTS[clip.font].family}"`, `${clip.bold ? 700 : 400} 40px "Fira Sans"`] : [],
  );
  const missing = [...new Set(needed)].filter((font) => !loaded.has(font));
  if (missing.length === 0) return false;
  // One letter from each file a font may be split into, so both are loaded.
  await Promise.all(missing.map((font) => document.fonts.load(font, 'A\u01ce').then(() => loaded.add(font), () => undefined)));
  return true;
}

const COVER_SIDE = 480;

/** A small picture for the projects screen. */
export async function renderCover(project: Project, tick: number, picture: PictureSource): Promise<Blob | null> {
  const { width, height } = project.canvas;
  const scale = COVER_SIDE / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;
  drawFrame(ctx, project, tick, picture, scale);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
}

/** Full-resolution PNG of one frame. */
export async function renderStill(project: Project, tick: number, picture: PictureSource): Promise<Blob> {
  await loadFonts(project);
  const canvas = document.createElement('canvas');
  canvas.width = project.canvas.width;
  canvas.height = project.canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not create a drawing surface.');
  drawFrame(ctx, project, tick, picture);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be created.'))), 'image/png'),
  );
}
