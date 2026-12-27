import { AudioLines, Blend, BookImage, Camera, Captions, Clapperboard, Cloud, Crop, Eraser, FolderPlus, Gauge, ImageUp, Images, LayoutGrid, Mic, MonitorSmartphone, Palette, Rewind, Scissors, ShoppingBag, SlidersHorizontal, Smile, Sparkles, Sticker, SunMedium, Type, UserRound, WandSparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ui } from '../../store/ui.ts';
import type { HomeSheet } from '../../store/ui.ts';
import { autoCut, startWith } from './start.ts';

const VIDEO = 'video/*,.mov,.mkv';
const PHOTO = 'image/*';
const PICTURE = `${VIDEO},${PHOTO}`;

export interface Tool {
  label: string;
  icon: LucideIcon;
  /** What it does, in the full list. */
  about: string;
  /** Asks for files, then does its work with them. */
  files?: { accept: string; multiple?: boolean; use: (files: File[]) => Promise<void> };
  open?: () => void;
  /** Needs something this app does not have yet. Says what. */
  soon?: { why: string; instead?: string };
}

const sheet = (name: HomeSheet) => () => ui.set({ homeSheet: name });
const PAID = 'It needs a large AI model running on a paid server, and VYRO Studio is free with nothing uploaded.';

export const TOOLS = {
  autoCut: { label: 'AutoCut', icon: Clapperboard, about: 'Turns your clips and a song into a video cut to the beat', files: { accept: `${PICTURE},audio/*`, multiple: true, use: autoCut } },
  retouch: { label: 'Retouch', icon: Smile, about: 'Smooths skin and keeps the details', files: { accept: PICTURE, use: (files) => startWith(files, 'retouch') } },
  aiGenerator: { label: 'AI generator', icon: Sparkles, about: 'Makes a video from a description', soon: { why: PAID, instead: 'Templates give you a finished layout to fill with your own pictures.' } },
  photoTools: { label: 'Photo tools', icon: ImageUp, about: 'Everything for a single photo', open: sheet('photo') },
  shoot: { label: 'Shoot and record', icon: Camera, about: 'Film, take a photo or record your voice', open: sheet('shoot') },
  enhance: { label: 'Auto enhance', icon: SunMedium, about: 'Fixes light and colour by itself', files: { accept: PICTURE, multiple: true, use: (files) => startWith(files, 'enhance') } },
  cover: { label: 'Cover maker', icon: BookImage, about: 'A picture with a title, for your video cover', files: { accept: PICTURE, use: (files) => startWith(files, 'cover') } },
  autoCaptions: { label: 'Auto captions', icon: Captions, about: 'Listens and writes the captions', soon: { why: 'Listening to speech needs a speech model that is still to be added. It can run on your phone for free, after one download.', instead: 'You can paste what is said and VYRO Studio times it for you, or import an SRT file.' } },
  clipper: { label: 'Auto clipper', icon: Scissors, about: 'Keeps the liveliest parts of a long video', open: sheet('clipper') },
  removeBackground: { label: 'Remove background', icon: Eraser, about: 'Clears a green screen or plain wall', files: { accept: PICTURE, use: (files) => startWith(files, 'cutout') } },
  aiPhoto: { label: 'AI photo editor', icon: Images, about: 'Changes a photo from a description', soon: { why: PAID, instead: 'Photo tools has filters, retouching, light and colour, cropping and background removal.' } },
  space: { label: 'Space', icon: Cloud, about: 'How much room your projects use', open: sheet('space') },
  marketing: { label: 'Marketing tools', icon: ShoppingBag, about: 'Ready-made adverts for products and events', open: () => ui.set({ homeTab: 'templates', templateGroup: 'marketing' }) },
  record: { label: 'Record', icon: Mic, about: 'Record your voice', open: sheet('record') },
  avatar: { label: 'Avatar tools', icon: UserRound, about: 'A presenter who speaks your words', soon: { why: PAID, instead: 'Record gives your video a voice, and Shoot and record films you.' } },
  generateMedia: { label: 'Generate media', icon: FolderPlus, about: 'Makes pictures and clips from a description', soon: { why: PAID } },
  desktop: { label: 'Desktop editor', icon: MonitorSmartphone, about: 'Edit on a bigger screen', open: sheet('desktop') },
  slideshow: { label: 'Photo slideshow', icon: Images, about: 'Your photos, one after another', files: { accept: PHOTO, multiple: true, use: (files) => startWith(files) } },
  captions: { label: 'Captions', icon: Captions, about: 'Timed captions from your script', files: { accept: VIDEO, use: (files) => startWith(files, 'captions') } },
  filters: { label: 'Filters', icon: Palette, about: 'Eight colour looks', files: { accept: PICTURE, use: (files) => startWith(files, 'filters') } },
  adjust: { label: 'Adjust', icon: SlidersHorizontal, about: 'Brightness, contrast and colour', files: { accept: PICTURE, use: (files) => startWith(files, 'adjust') } },
  effects: { label: 'Effects', icon: WandSparkles, about: 'Blur, sharpen and vignette', files: { accept: PICTURE, use: (files) => startWith(files, 'effects') } },
  crop: { label: 'Crop', icon: Crop, about: 'Cut away the edges', files: { accept: PICTURE, use: (files) => startWith(files, 'crop') } },
  speed: { label: 'Change speed', icon: Gauge, about: 'Slow motion or fast forward', files: { accept: VIDEO, use: (files) => startWith(files, 'speed') } },
  reverse: { label: 'Reverse', icon: Rewind, about: 'Play a video backwards', files: { accept: VIDEO, use: (files) => startWith(files, 'reverse') } },
  transitions: { label: 'Transitions', icon: Blend, about: 'Smooth changes between clips', files: { accept: PICTURE, multiple: true, use: (files) => startWith(files, 'transitions') } },
  text: { label: 'Add text', icon: Type, about: 'Titles and labels, with or without a video', open: sheet('text') },
  stickers: { label: 'Stickers', icon: Sticker, about: 'Shapes and emoji', files: { accept: PICTURE, use: (files) => startWith(files, 'stickers') } },
  music: { label: 'Add music', icon: AudioLines, about: 'Put a song under your video', files: { accept: `${PICTURE},audio/*`, multiple: true, use: (files) => startWith(files) } },
  all: { label: 'All tools', icon: LayoutGrid, about: '', open: sheet('all') },
} satisfies Record<string, Tool>;

export type ToolId = keyof typeof TOOLS;

export const HOME_GRID: ToolId[] = [
  'autoCut', 'retouch', 'aiGenerator', 'photoTools', 'shoot', 'enhance', 'cover', 'autoCaptions', 'clipper',
  'removeBackground', 'aiPhoto', 'space', 'marketing', 'record', 'avatar', 'generateMedia', 'desktop', 'all',
];

export const PHOTO_TOOLS: ToolId[] = ['filters', 'enhance', 'retouch', 'adjust', 'crop', 'removeBackground', 'cover', 'stickers'];
export const SMART_TOOLS: ToolId[] = ['autoCut', 'clipper', 'enhance', 'retouch', 'removeBackground'];
export const ALL_TOOLS = (Object.keys(TOOLS) as ToolId[]).filter((id) => id !== 'all');
export const toolOf = (id: ToolId): Tool => TOOLS[id];
