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
  { id: 'media', label: 'Media', icon: Film },
  { id: 'audio', label: 'Audio', icon: AudioLines },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'stickers', label: 'Stickers', icon: Sticker },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'transitions', label: 'Transitions', icon: Blend },
  { id: 'filters', label: 'Filters', icon: SlidersHorizontal },
  { id: 'captions', label: 'Captions', icon: Captions },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate, upcoming: { phase: 'After launch', summary: 'Start from a ready-made layout and swap in your own clips.' } },
  { id: 'ai', label: 'AI tools', icon: WandSparkles, upcoming: { phase: 'After launch', summary: 'Tools that run on your own device, so they stay free and private.' } },
];
