import type { Clip, MediaAsset, Project, TextClip } from '../types/project.ts';
import { croppedSize, isNeutral } from '../core/source.ts';
import { adjustColor } from './effects/colorPass.ts';
import { wrapText } from './textLayout.ts';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const CANVAS_FONT = 'Fira Sans';
/** Supplies the current picture for a video or image clip, or null if it is not ready. */
export type PictureSource = (clip: Clip) => CanvasImageSource | null;

const TEXT_WIDTH = 0.88;
const LINE_HEIGHT = 1.15;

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
 * `scale` is output size divided by project size (0.5 is a half-size preview).
 */
export function drawFrame(ctx: Context, project: Project, tick: number, picture: PictureSource, scale = 1): void {
  const { width, height, background } = project.canvas;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  for (const clip of visibleClips(project, tick)) {
    if (clip.kind === 'audio') continue;
    const { x, y, scale: zoom, rotation, opacity } = clip.transform;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(width * (0.5 + x), height * (0.5 + y));
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(zoom, zoom);
    if (clip.kind === 'text') {
      drawText(ctx, clip, width, height);
    } else {
      const source = picture(clip);
      const asset = project.media.find((item) => item.id === clip.mediaId);
      if (source && asset) {
        const fit = containSize(croppedSize(asset, clip.crop), width, height);
        // The picture can be smaller than its file, so crop by fraction rather than by pixel.
        const natural = sizeOf(source);
        const visible = croppedSize(natural, clip.crop);
        const detail = Math.min(1, (fit.width * zoom * scale) / visible.width);
        const image = isNeutral(clip.color) ? source : adjustColor(source, natural, detail, clip.color);
        const ratio = sizeOf(image).width / natural.width;
        ctx.drawImage(
          image,
          natural.width * clip.crop.left * ratio, natural.height * clip.crop.top * ratio, visible.width * ratio, visible.height * ratio,
          -fit.width / 2, -fit.height / 2, fit.width, fit.height,
        );
      }
    }
    ctx.restore();
  }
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

function drawText(ctx: Context, clip: TextClip, width: number, height: number): void {
  const size = (clip.fontSize * Math.min(width, height)) / 1080;
  ctx.font = `${clip.italic ? 'italic ' : ''}${clip.bold ? 700 : 400} ${size}px "${CANVAS_FONT}", sans-serif`;
  ctx.fillStyle = clip.color;
  ctx.textAlign = clip.align;
  ctx.textBaseline = 'middle';

  const boxWidth = width * TEXT_WIDTH;
  const lines = wrapText(clip.text, boxWidth, (line) => ctx.measureText(line).width);
  const anchor = clip.align === 'left' ? -boxWidth / 2 : clip.align === 'right' ? boxWidth / 2 : 0;
  const step = size * LINE_HEIGHT;
  lines.forEach((line, index) => ctx.fillText(line, anchor, (index - (lines.length - 1) / 2) * step));
}

/** Canvas text silently falls back to another font unless ours is loaded first. */
export async function loadCanvasFonts(): Promise<void> {
  await Promise.all([document.fonts.load(`400 40px "${CANVAS_FONT}"`), document.fonts.load(`700 40px "${CANVAS_FONT}"`)]);
}

/** Full-resolution PNG of one frame. */
export async function renderStill(project: Project, tick: number, picture: PictureSource): Promise<Blob> {
  await loadCanvasFonts();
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
