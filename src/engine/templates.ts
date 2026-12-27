import { addShots } from '../core/assemble.ts';
import type { Shot } from '../core/assemble.ts';
import { ASPECTS } from '../core/project.ts';
import { addTextClip, findAsset, setClipTiming, updateTransform } from '../core/operations.ts';
import type { TextStyle } from '../core/operations.ts';
import { TICKS_PER_SECOND } from '../core/time.ts';
import { NO_ANIMATION } from '../core/visual.ts';
import type { AnimationKind, AspectId, FilterId, Project, TransitionKind } from '../types/project.ts';
import { coverScale } from './compositor.ts';

interface Words extends TextStyle {
  /** Seconds. */
  at: number;
  length: number;
  in?: AnimationKind;
  x?: number;
}

export interface Template {
  id: string;
  name: string;
  about: string;
  group: 'social' | 'marketing';
  aspect: Exclude<AspectId, 'custom'>;
  /** How many files look best. Fewer are repeated and more are left out. */
  files: number;
  shots: { length: number; transition?: TransitionKind; push?: number; fit?: boolean }[];
  words: Words[];
  filter: FilterId;
  background: string;
  /** The moment that shows it best, in seconds. */
  sample: number;
}

const bold = { bold: true, shadow: true } as const;

export const TEMPLATES: Template[] = [
  {
    id: 'arrival', name: 'New arrival', about: 'Show off a product', group: 'marketing', aspect: '9:16', files: 3, filter: 'vivid', background: '#000000', sample: 1.4,
    shots: [{ length: 3, push: 0.12 }, { length: 2.5, transition: 'slide', push: 0.1 }, { length: 3.5, transition: 'zoom', push: 0.08 }],
    words: [
      { text: 'NEW IN', at: 0.2, length: 2.6, fontSize: 260, font: 'anton', bold: false, shadow: true, y: -0.28, in: 'pop' },
      { text: 'Product name', at: 3.1, length: 2.3, fontSize: 104, font: 'montserrat', ...bold, y: 0.3, in: 'slide-up' },
      { text: 'Order today', at: 5.8, length: 3.2, fontSize: 92, font: 'montserrat', bold: true, color: '#121110', background: '#f6ecb4', y: 0.3, in: 'pop' },
    ],
  },
  {
    id: 'sale', name: 'Big sale', about: 'Announce a discount', group: 'marketing', aspect: '9:16', files: 2, filter: 'noir', background: '#7a1420', sample: 1.6,
    shots: [{ length: 3.5, push: 0.1 }, { length: 3.5, transition: 'wipe', push: 0.1 }],
    words: [
      { text: 'SALE', at: 0.2, length: 3.2, fontSize: 420, font: 'anton', bold: false, color: '#ffd34d', shadow: true, y: -0.2, in: 'zoom' },
      { text: '30% off everything', at: 0.7, length: 2.7, fontSize: 88, font: 'montserrat', ...bold, y: 0.06, in: 'slide-up' },
      { text: 'Ends Sunday', at: 3.8, length: 3.2, fontSize: 150, font: 'anton', bold: false, shadow: true, y: -0.05, in: 'pop' },
      { text: 'Send us a message', at: 4.3, length: 2.7, fontSize: 72, font: 'montserrat', bold: true, color: '#121110', background: '#ffd34d', y: 0.12, in: 'fade' },
    ],
  },
  {
    id: 'before', name: 'Before and after', about: 'Two pictures, one change', group: 'marketing', aspect: '4:5', files: 2, filter: 'none', background: '#000000', sample: 1,
    shots: [{ length: 3 }, { length: 3.5, transition: 'wipe' }],
    words: [
      { text: 'Before', at: 0, length: 2.8, fontSize: 90, font: 'poppins', bold: true, background: '#121110', y: 0.38 },
      { text: 'After', at: 3.2, length: 3.3, fontSize: 90, font: 'poppins', bold: true, color: '#121110', background: '#ffffff', y: 0.38, in: 'pop' },
    ],
  },
  {
    id: 'event', name: 'Event invite', about: 'Name, date and place', group: 'marketing', aspect: '1:1', files: 1, filter: 'cinematic', background: '#000000', sample: 3,
    shots: [{ length: 7, push: 0.15 }],
    words: [
      { text: 'You are invited', at: 0.3, length: 6.7, fontSize: 64, font: 'gelasio', bold: false, italic: true, shadow: true, y: -0.24, in: 'fade' },
      { text: 'Event name', at: 0.8, length: 6.2, fontSize: 150, font: 'gelasio', ...bold, y: -0.08, in: 'slide-up' },
      { text: 'Saturday 14 March, 4 pm\nVenue, city', at: 1.6, length: 5.4, fontSize: 58, font: 'montserrat', bold: false, shadow: true, y: 0.16, in: 'fade' },
    ],
  },
  {
    id: 'vlog', name: 'Day in my life', about: 'Quick cuts with a title', group: 'social', aspect: '9:16', files: 5, filter: 'warm', background: '#000000', sample: 1,
    shots: [{ length: 2.4 }, { length: 1.8 }, { length: 1.8, transition: 'slide' }, { length: 1.8 }, { length: 2.6, transition: 'zoom' }],
    words: [
      { text: 'A day in\nmy life', at: 0.2, length: 2.2, fontSize: 170, font: 'archivo', bold: false, shadow: true, y: 0, in: 'pop' },
      { text: 'See you tomorrow', at: 7.9, length: 2.5, fontSize: 84, font: 'poppins', ...bold, y: 0.3, in: 'fade' },
    ],
  },
  {
    id: 'memories', name: 'Photo memories', about: 'A slow, gentle slideshow', group: 'social', aspect: '4:5', files: 6, filter: 'faded', background: '#000000', sample: 1.8,
    shots: Array.from({ length: 6 }, (_, i) => ({ length: 3, push: 0.1, ...(i > 0 && { transition: 'dissolve' as const }) })),
    words: [{ text: 'Moments to keep', at: 0.4, length: 2.6, fontSize: 110, font: 'gelasio', bold: false, italic: true, shadow: true, y: 0.3, in: 'fade' }],
  },
  {
    id: 'quote', name: 'Quote', about: 'Your words over one picture', group: 'social', aspect: '1:1', files: 1, filter: 'mono', background: '#000000', sample: 5,
    shots: [{ length: 7, push: 0.12 }],
    words: [
      { text: 'Write something worth\nremembering here', at: 0.4, length: 6.6, fontSize: 92, font: 'gelasio', bold: true, shadow: true, reveal: 'words', y: -0.04 },
      { text: 'Your name', at: 2.8, length: 4.2, fontSize: 48, font: 'montserrat', bold: false, y: 0.2, in: 'fade' },
    ],
  },
  {
    id: 'travel', name: 'Travel recap', about: 'Places with big lettering', group: 'social', aspect: '16:9', files: 4, filter: 'cinematic', background: '#000000', sample: 1.2,
    shots: [{ length: 3, push: 0.1 }, { length: 2.2, transition: 'slide' }, { length: 2.2, transition: 'slide' }, { length: 3, transition: 'dissolve', push: 0.1 }],
    words: [
      { text: 'LAGOS', at: 0.2, length: 2.6, fontSize: 330, font: 'anton', bold: false, shadow: true, y: 0, in: 'zoom' },
      { text: 'Until next time', at: 7.8, length: 2.6, fontSize: 90, font: 'gelasio', bold: false, italic: true, shadow: true, y: 0.3, in: 'fade' },
    ],
  },
];

/** Fills a template with files that are already in the project. The words are ordinary text, ready to change. */
export function fillTemplate(project: Project, template: Template, assetIds: string[]): Project {
  const shape = ASPECTS.find((item) => item.id === template.aspect);
  const pictures = assetIds.filter((id) => (findAsset(project, id)?.kind ?? 'audio') !== 'audio');
  if (!shape || pictures.length === 0) return project;
  const { width, height } = shape;
  const canvas = { aspect: shape.id, width, height, background: template.background };
  const shots = template.shots.map((shot, i): Shot => {
    const assetId = pictures[i % pictures.length] ?? '';
    const asset = findAsset(project, assetId);
    return {
      ...shot,
      assetId,
      scale: asset ? coverScale(asset, width, height) : 1,
      filter: { id: template.filter, strength: 70 },
      // A video used again carries on from where it was, rather than repeating.
      from: Math.floor(i / pictures.length) * shot.length,
    };
  });
  let result = addShots({ ...project, canvas }, shots);
  for (const { at, length, in: entrance = 'none', x = 0, ...style } of template.words) {
    const added = addTextClip(result, at * TICKS_PER_SECOND, { ...style, animation: { ...NO_ANIMATION, in: entrance } });
    result = setClipTiming(added.project, added.clipId, { duration: length * TICKS_PER_SECOND });
    if (x) result = updateTransform(result, added.clipId, { x });
  }
  return result;
}
