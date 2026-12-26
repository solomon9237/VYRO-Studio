import { TICKS_PER_SECOND } from './time.ts';

export interface Line {
  start: number;
  duration: number;
  text: string;
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const toTicks = (stamp: string): number | null => {
  const match = TIME.exec(stamp);
  if (!match) return null;
  const [, hours = '0', minutes = '0', seconds = '0', fraction = '0'] = match;
  const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction}`);
  return Math.round(total * TICKS_PER_SECOND);
};

/** Reads SRT and WebVTT subtitle files. Formatting tags are dropped. */
export function parseSubtitles(file: string): Line[] {
  const blocks = file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  return blocks.flatMap((block) => {
    const rows = block.split('\n');
    const timing = rows.findIndex((row) => row.includes('-->'));
    const [from, to] = (rows[timing] ?? '').split('-->').map(toTicks);
    const text = rows.slice(timing + 1).join('\n').replace(/<[^>]*>|\{[^}]*\}/g, '').trim();
    if (timing === -1 || from == null || to == null || to <= from || !text) return [];
    return [{ start: from, duration: to - from, text }];
  });
}

const WORDS_PER_SECOND = 2.6;
const MAX_WORDS = 7;
const SHORTEST = 0.8 * TICKS_PER_SECOND;

/** Cuts a script into short captions, one after another, at a natural speaking pace. */
export function splitScript(script: string, start: number): Line[] {
  const phrases = script.split(/\n+|(?<=[.!?…])\s+/).map((phrase) => phrase.trim()).filter(Boolean);
  let at = start;
  return phrases.flatMap((phrase) => {
    const words = phrase.split(/\s+/);
    // Even parts read better than a full line followed by a single word.
    const parts = Math.ceil(words.length / MAX_WORDS);
    return Array.from({ length: parts }, (_, i) => {
      const chosen = words.slice(Math.round((i * words.length) / parts), Math.round(((i + 1) * words.length) / parts));
      const duration = Math.max(SHORTEST, Math.round((chosen.length / WORDS_PER_SECOND) * TICKS_PER_SECOND));
      const line = { start: at, duration, text: chosen.join(' ') };
      at += duration;
      return line;
    });
  });
}
