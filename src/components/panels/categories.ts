import { AudioLines, Blend, Captions, Film, LayoutTemplate, SlidersHorizontal, Sparkles, Sticker, Type, WandSparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PanelId } from '../../store/ui.ts';

export interface Category {
  id: PanelId;
  label: string;
  icon: LucideIcon;
  /** Set until the tool is built. The panel says so instead of showing controls that do nothing. */
  upcoming?: { phase: string; summary: string };
}

export const CATEGORIES: Category[] = [
  { id: 'media', label: 'Media', icon: Film, upcoming: { phase: 'Phase 2', summary: 'Import videos, images and music from your device, preview them and add them to the timeline. Files will not be uploaded anywhere.' } },
  { id: 'audio', label: 'Audio', icon: AudioLines, upcoming: { phase: 'Phase 4', summary: 'Add background music, adjust volume, fade in and out, and separate the sound from a video.' } },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'stickers', label: 'Stickers', icon: Sticker, upcoming: { phase: 'Phase 5', summary: 'Place shapes and stickers on top of your video.' } },
  { id: 'effects', label: 'Effects', icon: Sparkles, upcoming: { phase: 'Phase 5', summary: 'Blur, sharpen and vignette any clip.' } },
  { id: 'transitions', label: 'Transitions', icon: Blend, upcoming: { phase: 'Phase 5', summary: 'Fade, dissolve, slide, zoom, blur and wipe between clips.' } },
  { id: 'filters', label: 'Filters', icon: SlidersHorizontal, upcoming: { phase: 'Phase 5', summary: 'Cinematic, vintage, warm, cool and black and white looks, with basic colour grading.' } },
  { id: 'captions', label: 'Captions', icon: Captions, upcoming: { phase: 'Phase 5', summary: 'Write subtitles, time them to speech and animate them.' } },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate, upcoming: { phase: 'After launch', summary: 'Start from a ready-made layout and swap in your own clips.' } },
  { id: 'ai', label: 'AI tools', icon: WandSparkles, upcoming: { phase: 'After launch', summary: 'Tools that run on your own device, so they stay free and private.' } },
];
