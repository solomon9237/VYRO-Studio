import type { FilterId } from '../../types/project.ts';

/** A colour look: contrast and saturation, a tint for dark and light areas, and a lift of the blacks. */
export interface FilterLook {
  name: string;
  contrast: number;
  saturation: number;
  lift: number;
  shadows: [number, number, number];
  highlights: [number, number, number];
}

const look = (name: string, contrast: number, saturation: number, lift = 0, shadows: FilterLook['shadows'] = [0, 0, 0], highlights: FilterLook['highlights'] = [0, 0, 0]): FilterLook =>
  ({ name, contrast, saturation, lift, shadows, highlights });

export const FILTERS: Record<FilterId, FilterLook> = {
  none: look('Original', 1, 1),
  cinematic: look('Cinematic', 1.12, 0.92, 0.01, [-0.05, 0.02, 0.07], [0.08, 0.02, -0.06]),
  vintage: look('Vintage', 0.88, 0.7, 0.06, [0.05, 0.01, -0.02], [0.06, 0.03, -0.1]),
  warm: look('Warm', 1.02, 1.05, 0, [0.04, 0, -0.04], [0.09, 0.02, -0.1]),
  cool: look('Cool', 1.02, 0.95, 0, [-0.04, 0, 0.06], [-0.08, 0.01, 0.08]),
  mono: look('Black and white', 1.08, 0),
  noir: look('Noir', 1.5, 0, -0.03),
  vivid: look('Vivid', 1.12, 1.4),
  faded: look('Faded', 0.78, 0.8, 0.1),
};
