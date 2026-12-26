import { FONTS } from '../core/fonts.ts';
import { TICKS_PER_SECOND } from '../core/time.ts';
import type { TextClip } from '../types/project.ts';
import type { Context } from './compositor.ts';
import { wrapText } from './textLayout.ts';

const TEXT_WIDTH = 0.88;
const LINE_HEIGHT = 1.2;

/** Letters a font lacks come from Fira Sans, which covers Yoruba, Igbo and Hausa. */
export const fontOf = (clip: Pick<TextClip, 'font' | 'bold' | 'italic'>, size: number): string =>
  `${clip.italic ? 'italic ' : ''}${clip.bold ? 700 : 400} ${size}px "${FONTS[clip.font].family}", "Fira Sans", sans-serif`;

interface Word {
  text: string;
  x: number;
  y: number;
}

/**
 * How many words are showing, or which one is being spoken. Longer words take longer.
 * `into` is how far through the clip we are, from 0 to 1.
 */
export function wordAt(words: string[], into: number): number {
  const total = words.reduce((sum, word) => sum + word.length + 1, 0);
  let passed = 0;
  for (let i = 0; i < words.length; i += 1) {
    passed += (words[i]?.length ?? 0) + 1;
    if (into * total < passed) return i;
  }
  return words.length - 1;
}

/** Characters typed so far, at a readable pace that always finishes before the clip does. */
export function typedAt(length: number, ticks: number, duration: number): number {
  const needed = Math.min(duration * 0.7, (length / 18) * TICKS_PER_SECOND);
  return Math.floor(length * Math.min(1, needed > 0 ? ticks / needed : 1));
}

/** Draws around the current origin. `pixels` is how many output pixels one unit covers, which shadows need. */
export function drawText(ctx: Context, clip: TextClip, width: number, height: number, tick: number, pixels: number): void {
  const size = (clip.fontSize * Math.min(width, height)) / 1080;
  ctx.font = fontOf(clip, size);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const boxWidth = width * TEXT_WIDTH;
  const lines = wrapText(clip.text, boxWidth, (line) => ctx.measureText(line).width);
  const step = size * LINE_HEIGHT;
  const space = ctx.measureText(' ').width;
  const words: Word[] = [];
  const boxes: { x: number; y: number; width: number }[] = [];
  lines.forEach((line, index) => {
    const lineWidth = ctx.measureText(line).width;
    const left = clip.align === 'left' ? -boxWidth / 2 : clip.align === 'right' ? boxWidth / 2 - lineWidth : -lineWidth / 2;
    const y = (index - (lines.length - 1) / 2) * step;
    if (line.trim()) boxes.push({ x: left, y, width: lineWidth });
    let x = left;
    for (const text of line.split(' ')) {
      if (text) words.push({ text, x, y });
      x += ctx.measureText(text).width + space;
    }
  });

  if (clip.background) {
    const pad = size * 0.28;
    ctx.fillStyle = clip.background;
    ctx.beginPath();
    // Overlapping slightly, so lines join into one shape without a seam.
    for (const box of boxes) ctx.roundRect(box.x - pad, box.y - step / 2 - pad * 0.3, box.width + pad * 2, step + pad * 0.6, size * 0.18);
    ctx.fill();
  }

  const into = Math.max(0, tick - clip.start);
  let typed = clip.reveal === 'type' ? typedAt(words.reduce((sum, word) => sum + word.text.length, 0), into, clip.duration) : Infinity;
  const current = wordAt(words.map((word) => word.text), into / (clip.duration * (clip.reveal === 'words' ? 0.8 : 1)));

  words.forEach((word, index) => {
    if (clip.reveal === 'words' && index > current) return;
    const text = word.text.slice(0, typed);
    typed -= word.text.length;
    if (!text) return;
    if (clip.shadow) {
      ctx.shadowColor = 'rgb(0 0 0 / 0.65)';
      ctx.shadowBlur = size * 0.12 * pixels;
      ctx.shadowOffsetY = size * 0.05 * pixels;
    }
    if (clip.outline) {
      ctx.strokeStyle = clip.outline;
      ctx.lineWidth = size * 0.16;
      ctx.strokeText(text, word.x, word.y);
      // One shadow is enough. A second would fall on the outline.
      ctx.shadowColor = 'transparent';
    }
    ctx.fillStyle = clip.reveal === 'highlight' && index === current ? clip.accent : clip.color;
    ctx.fillText(text, word.x, word.y);
  });
}
