import type { FontId } from '../types/project.ts';

/** Every font is served with the app, so text looks the same on every device. */
export const FONTS: Record<FontId, { family: string; label: string }> = {
  fira: { family: 'Fira Sans', label: 'Fira Sans' },
  montserrat: { family: 'Montserrat', label: 'Montserrat' },
  poppins: { family: 'Poppins', label: 'Poppins' },
  anton: { family: 'Anton', label: 'Anton' },
  archivo: { family: 'Archivo Black', label: 'Archivo Black' },
  gelasio: { family: 'Gelasio', label: 'Gelasio' },
  comic: { family: 'Comic Relief', label: 'Comic Relief' },
};
