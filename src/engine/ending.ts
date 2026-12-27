import { createId, createTrack } from '../core/project.ts';
import { projectDuration } from '../core/operations.ts';
import { TICKS_PER_SECOND } from '../core/time.ts';
import { CENTRED, NO_ANIMATION, PLAIN_TEXT } from '../core/visual.ts';
import type { Clip, Project } from '../types/project.ts';
import { LOGO_SYMBOL } from './stickers.ts';

const LENGTH = 2.5 * TICKS_PER_SECOND;
const INK = '#121110';
const RAISED = -0.08;

/** The project with a closing card after it: the logo and a line of the user's own. Only exports use it. */
export function withEnding(project: Project, text: string): Project {
  const start = projectDuration(project);
  if (start === 0) return project;
  const { width, height } = project.canvas;
  // In front of everything, with the words first and the backdrop last.
  const words = createTrack('text', project.tracks);
  const logo = createTrack('overlay', project.tracks);
  const backdrop = { ...logo, id: createId() };
  const base = { start, duration: LENGTH, keyframes: [] };
  const clips: Clip[] = [
    { ...base, id: createId(), trackId: backdrop.id, kind: 'sticker', symbol: 'square', tint: INK, animation: NO_ANIMATION, transform: { ...CENTRED, scale: (Math.max(width, height) / Math.min(width, height)) * 5 } },
    { ...base, id: createId(), trackId: logo.id, kind: 'sticker', symbol: LOGO_SYMBOL, tint: '#d6b172', animation: { ...NO_ANIMATION, in: 'fade' }, transform: { ...CENTRED, y: text.trim() ? RAISED : 0 } },
  ];
  if (text.trim()) {
    clips.push({
      ...PLAIN_TEXT, ...base, id: createId(), trackId: words.id, kind: 'text', text: text.trim(), fontSize: 54, color: '#f1ede4', bold: false, italic: false, align: 'center',
      animation: { ...NO_ANIMATION, in: 'fade' }, // Measured from the logo by the shorter side, so the gap looks the same in every shape.
      transform: { ...CENTRED, y: RAISED + (0.25 * Math.min(width, height)) / height },
    });
  }
  return { ...project, tracks: [words, logo, backdrop, ...project.tracks], clips: [...project.clips, ...clips] };
}
