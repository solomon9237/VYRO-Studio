import type { TextStyle } from '../../core/operations.ts';
import { PLAIN_TEXT } from '../../core/visual.ts';

/** How captions look until the user chooses otherwise. */
export const CAPTION_STYLE: TextStyle = { ...PLAIN_TEXT, font: 'montserrat', bold: true, color: '#ffffff', outline: '#000000', background: null, reveal: 'none', text: '', fontSize: 62, y: 0.3 };
