import type { Line } from './captions.ts';
import { TICKS_PER_SECOND } from './time.ts';

/** Speech models listen at this many samples a second. */
export const SPEECH_RATE = 16_000;
/** They hear at most 30 seconds at a time. */
const LONGEST = 28;

/** Mixes 48 kHz stereo down to what the model needs. The length must be a multiple of three. */
export function toSpeechRate(left: Float32Array, right: Float32Array): Float32Array {
  const at = (i: number) => ((left[i] ?? 0) + (right[i] ?? 0)) / 2;
  const last = left.length - 1;
  // Neighbours are averaged in, because sounds too high to keep would otherwise turn into noise.
  return Float32Array.from({ length: Math.floor(left.length / 3) }, (_, n) => {
    const i = n * 3 + 1;
    return (at(Math.max(0, i - 2)) + 2 * at(i - 1) + 3 * at(i) + 2 * at(i + 1) + at(Math.min(last, i + 2))) / 9;
  });
}

export interface Span {
  /** Seconds. */
  from: number;
  to: number;
}

const STEP = 0.03;
const PAUSE = 0.5;
const MARGIN = 0.2;
const LONG_PAUSE = 3;

/**
 * Where someone may be speaking, in stretches the model can take, cut at pauses. Silence is
 * left out, because models invent words when they are given nothing to hear.
 */
export function speechSpans(samples: Float32Array): Span[] {
  const size = Math.round(STEP * SPEECH_RATE);
  const levels = Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => {
    let sum = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let s = i * size; s < end; s += 1) sum += (samples[s] ?? 0) ** 2;
    return Math.sqrt(sum / size);
  });
  const sorted = [...levels].sort((a, b) => a - b);
  const share = (part: number) => sorted[Math.floor((sorted.length - 1) * part)] ?? 0;
  const threshold = Math.max(0.003, Math.min(share(0.1) * 3, share(0.95) * 0.2));

  const heard: Span[] = [];
  levels.forEach((level, i) => {
    if (level < threshold) return;
    const previous = heard.at(-1);
    if (previous && i * STEP - previous.to < PAUSE) previous.to = (i + 1) * STEP;
    else heard.push({ from: i * STEP, to: (i + 1) * STEP });
  });

  const length = samples.length / SPEECH_RATE;
  const pieces = heard.filter(({ from, to }) => to - from > 0.1).flatMap(({ from, to }) => {
    const parts: Span[] = [];
    let start = from;
    while (to - start > LONGEST) {
      // Nobody paused, so cut where it was quietest.
      let cut = start + LONGEST;
      let quietest = Infinity;
      for (let i = Math.ceil((start + LONGEST * 0.6) / STEP); i * STEP < start + LONGEST; i += 1) {
        if ((levels[i] ?? 0) < quietest) {
          quietest = levels[i] ?? 0;
          cut = i * STEP;
        }
      }
      parts.push({ from: start, to: cut });
      start = cut;
    }
    return [...parts, { from: start, to }];
  });

  // The model takes as long over a word as over 30 seconds, so nearby pieces share one turn.
  const spans: Span[] = [];
  for (const piece of pieces) {
    const previous = spans.at(-1);
    if (previous && piece.to - previous.from <= LONGEST && piece.from - previous.to < LONG_PAUSE) previous.to = piece.to;
    else spans.push({ ...piece });
  }
  return spans.map(({ from, to }, i) => ({
    from: Math.max(0, from - MARGIN, spans[i - 1]?.to ?? 0),
    to: Math.min(length, to + MARGIN, spans[i + 1]?.from ?? Infinity),
  }));
}

export interface Word {
  text: string;
  /** Seconds from the start of the stretch. The model sometimes leaves the end out. */
  from: number;
  to: number | null;
}

const MOST_WORDS = 6;
const MOST_LETTERS = 32;
const NOISE = /^[[(*♪].*|^[♪\s]*$/;

/** Fixes missing or muddled word times, sharing the stretch out by length of word when they are no use. */
function steady(words: Word[], length: number): { text: string; from: number; to: number }[] {
  const clean = words.map(({ text, from, to }) => ({ text: text.trim(), from, to })).filter(({ text }) => !NOISE.test(text));
  let last = 0;
  let muddled = 0;
  const timed = clean.map(({ text, from, to }, i) => {
    const start = Number.isFinite(from) ? Math.min(length, from) : last;
    if (start < last - 0.05 || (to !== null && to <= start)) muddled += 1;
    const begin = Math.max(last, start);
    const end = Math.min(length, Math.max(begin + 0.05, to ?? clean[i + 1]?.from ?? begin + 0.4));
    last = end;
    return { text, from: begin, to: end };
  });
  if (muddled <= clean.length / 3) return timed;
  const letters = clean.reduce((sum, { text }) => sum + text.length + 1, 0);
  let at = 0;
  return clean.map(({ text }) => {
    const from = at;
    at += ((text.length + 1) / letters) * length;
    return { text, from, to: at };
  });
}

/** Groups words into short captions that end where a sentence or a breath does. */
export function wordsToLines(words: Word[], span: Span): Line[] {
  const timed = steady(words, span.to - span.from);
  const groups: (typeof timed)[] = [];
  let letters = 0;
  timed.forEach((word, i) => {
    const group = groups.at(-1);
    const before = timed[i - 1];
    const ends = before && (/[.!?…]["')]?$/.test(before.text) || (/[,;:]$/.test(before.text) && (group?.length ?? 0) >= 4));
    if (!group || !before || ends || word.from - before.to > 0.6 || group.length >= MOST_WORDS || letters + word.text.length > MOST_LETTERS) {
      groups.push([word]);
      letters = word.text.length;
    } else {
      group.push(word);
      letters += word.text.length + 1;
    }
  });
  return groups.map((group, i) => {
    const from = group[0]?.from ?? 0;
    const end = group.at(-1)?.to ?? from;
    // Held a moment longer, which is easier to read, but never over the next one.
    const to = Math.min(Math.max(end + 0.25, from + 0.5), groups[i + 1]?.[0]?.from ?? Infinity);
    return {
      start: Math.round((span.from + from) * TICKS_PER_SECOND),
      duration: Math.max(1, Math.round((to - from) * TICKS_PER_SECOND)),
      text: group.map(({ text }) => text).join(' '),
    };
  });
}
