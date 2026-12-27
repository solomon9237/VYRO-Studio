/** The VYRO logo. Drawn like a shape but not offered as a sticker. */
export const LOGO_SYMBOL = 'vyro-logo';
export const LOGO_PATH = 'M4 10H22.9L56.6 68.5 89 12.4 86.8 10H96L50 90ZM12.4 15H20L53.8 73.5 50 80.1ZM30.5 10H39.6L37.4 12.4 50 34 63.8 10H82.7L56.6 55.5ZM52.9 38.8 66.7 15H74.2L56.6 45.6Z';

/** Shapes drawn in a 100 by 100 box. Used by the panel and the compositor alike. */
export const SHAPES: Record<string, { label: string; path: string }> = {
  circle: { label: 'Circle', path: 'M50 5a45 45 0 1 0 0 90a45 45 0 1 0 0-90Z' },
  ring: { label: 'Ring', path: 'M50 5a45 45 0 1 0 0 90a45 45 0 1 0 0-90ZM50 15a35 35 0 1 1 0 70a35 35 0 1 1 0-70Z' },
  square: { label: 'Square', path: 'M18 8H82Q92 8 92 18V82Q92 92 82 92H18Q8 92 8 82V18Q8 8 18 8Z' },
  triangle: { label: 'Triangle', path: 'M50 10L95 90H5Z' },
  star: { label: 'Star', path: 'M50 4L63 37L98 39L71 61L80 95L50 76L20 95L29 61L2 39L37 37Z' },
  heart: { label: 'Heart', path: 'M50 92C20 68 4 52 4 32A24 24 0 0 1 50 22A24 24 0 0 1 96 32C96 52 80 68 50 92Z' },
  arrow: { label: 'Arrow', path: 'M4 38H56V14L96 50L56 86V62H4Z' },
  bubble: { label: 'Speech bubble', path: 'M18 10H82Q94 10 94 22V58Q94 70 82 70H48L26 92V70H18Q6 70 6 58V22Q6 10 18 10Z' },
  bolt: { label: 'Lightning', path: 'M60 3L16 56H44L36 97L84 40H54Z' },
  check: { label: 'Tick', path: 'M8 54L22 40L40 58L78 16L92 30L40 88Z' },
  cross: { label: 'Cross', path: 'M20 6L50 36L80 6L94 20L64 50L94 80L80 94L50 64L20 94L6 80L36 50L6 20Z' },
  burst: { label: 'Burst', path: 'M50 2L59 20L76 9L78 29L98 28L86 45L99 60L80 64L83 84L65 77L56 96L45 79L28 91L26 71L6 72L17 55L2 41L21 36L18 16L36 22Z' },
};

export const EMOJI = ['😂', '❤️', '🔥', '😍', '👍', '🙏', '🎉', '💯', '😭', '👏', '😎', '✨', '💪', '👀', '🤔', '🎵'];

/** Emoji come from the device, so they look a little different on each. */
export const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
