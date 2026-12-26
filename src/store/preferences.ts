import { createStore } from './createStore.ts';

export type PreviewQuality = 1 | 0.5 | 0.25;

export interface Preferences {
  displayName: string;
  previewQuality: PreviewQuality;
  safeGuides: boolean;
  snapping: boolean;
  tourSeen: boolean;
  pixelsPerSecond: number;
  /** Opened again on the next visit. */
  lastProject: string;
}

const KEY = 'vyro.preferences';
const defaults: Preferences = { displayName: '', previewQuality: 1, safeGuides: false, snapping: true, tourSeen: false, pixelsPerSecond: 60, lastProject: '' };

function read(): Preferences {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return defaults;
    // Keep only known keys whose type still matches.
    const valid = Object.entries(saved).filter(([key, value]) => typeof value === typeof defaults[key as keyof Preferences]);
    return { ...defaults, ...Object.fromEntries(valid) };
  } catch {
    return defaults;
  }
}

export const preferences = createStore<Preferences>(read());

preferences.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(preferences.get()));
  } catch {
    // Private browsing can refuse storage. Preferences then last for this visit only.
  }
});
