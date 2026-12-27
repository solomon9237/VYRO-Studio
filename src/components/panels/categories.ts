import { AudioLines, Blend, Captions, Film, Palette, Sparkles, Sticker, Type } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PanelId } from '../../store/ui.ts';

export interface Category {
  id: PanelId;
  label: string;
  icon: LucideIcon;
}

export const CATEGORIES: Category[] = [
  { id: 'media', label: 'Media', icon: Film },
  { id: 'audio', label: 'Audio', icon: AudioLines },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'stickers', label: 'Stickers', icon: Sticker },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'transitions', label: 'Transitions', icon: Blend },
  { id: 'filters', label: 'Filters', icon: Palette },
  { id: 'captions', label: 'Captions', icon: Captions },
];
