import type { ColorAdjust } from '../types/project.ts';

/** Pixels as a canvas gives them: red, green, blue and opacity, one after another. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Colour settings that bring a picture to a fuller range of light and livelier colour. */
export function suggestColor({ data }: Pixels): ColorAdjust {
  const levels: number[] = [];
  let colorful = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
    levels.push((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
    const high = Math.max(r, g, b);
    colorful += high ? (high - Math.min(r, g, b)) / high : 0;
  }
  if (levels.length === 0) return { brightness: 0, contrast: 0, saturation: 0 };
  const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  levels.sort((a, b) => a - b);
  const at = (share: number) => levels[Math.floor((levels.length - 1) * share)] ?? 0;
  const spread = Math.max(0.05, at(0.98) - at(0.02));
  const saturation = colorful / levels.length;
  return {
    brightness: Math.round(clamp((0.47 / Math.max(0.05, mean) - 1) * 70, -20, 35)),
    contrast: Math.round(clamp((0.9 / spread - 1) * 60, 0, 30)),
    // A picture with no colour at all was meant to be black and white.
    saturation: saturation < 0.03 ? 0 : Math.round(clamp((0.42 - saturation) * 90, 0, 28)),
  };
}

const hex = (value: number): string => Math.round(value).toString(16).padStart(2, '0');

/** The commonest colour around the top and sides, where the background shows. `share` is how much of the edge it covers. */
export function backgroundColor({ data, width, height }: Pixels): { color: string; share: number } {
  const groups = new Map<number, [count: number, r: number, g: number, b: number]>();
  let total = 0;
  const add = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
    const group = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const known = groups.get(group) ?? [0, 0, 0, 0];
    groups.set(group, [known[0] + 1, known[1] + r, known[2] + g, known[3] + b]);
    total += 1;
  };
  const deep = Math.max(1, Math.round(Math.min(width, height) * 0.06));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) if (y < deep || x < deep || x >= width - deep) add(x, y);
  }
  const [count, r, g, b] = [...groups.values()].sort((one, two) => two[0] - one[0])[0] ?? [1, 0, 0, 0];
  return { color: `#${hex(r / count)}${hex(g / count)}${hex(b / count)}`, share: count / Math.max(1, total) };
}
