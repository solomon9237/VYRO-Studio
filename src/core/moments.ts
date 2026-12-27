/**
 * Finds good places to cut from loudness alone. `peaks` holds the loudest point of each
 * slice of sound, from 0 to 255, at `rate` slices a second.
 */

/** Seconds at which to change picture: on the strongest beat within reach of the last change. */
export function beatCuts(peaks: Uint8Array | null, rate: number, count: number, shortest = 1.6, longest = 3): number[] {
  const usual = (shortest + longest) / 2;
  const cuts: number[] = [];
  let last = 0;
  for (let i = 0; i < count; i += 1) {
    let best = last + usual;
    if (peaks) {
      let rise = 12;
      for (let at = Math.round((last + shortest) * rate); at < Math.min(peaks.length, (last + longest) * rate); at += 1) {
        // Compared with a moment before, so that a drum counts and a held note does not.
        const before = ((peaks[at - 2] ?? 0) + (peaks[at - 3] ?? 0) + (peaks[at - 4] ?? 0)) / 3;
        const jump = (peaks[at] ?? 0) - before;
        if (jump > rise) {
          rise = jump;
          best = at / rate;
        }
      }
    }
    cuts.push(best);
    last = best;
  }
  return cuts;
}

export interface Part {
  from: number;
  length: number;
}

const PIECE = 5;

/** The liveliest parts of a recording, in order, adding up to about `wanted` seconds. */
export function bestParts(peaks: Uint8Array | null, rate: number, duration: number, wanted: number): Part[] {
  if (duration <= wanted) return [{ from: 0, length: duration }];
  const pieces = Math.max(1, Math.round(wanted / PIECE));
  const length = wanted / pieces;
  const slots = Math.floor(duration / length);
  const loudness = Array.from({ length: slots }, (_, slot) => {
    let sum = 0;
    for (let at = Math.floor(slot * length * rate); at < Math.min(peaks?.length ?? 0, (slot + 1) * length * rate); at += 1) sum += (peaks?.[at] ?? 0) ** 2;
    return { slot, sum };
  });
  // Without sound there is nothing to go by, so the parts are spread evenly.
  const silent = loudness.every(({ sum }) => sum === 0);
  const chosen = silent
    ? Array.from({ length: pieces }, (_, i) => Math.floor(((i + 0.5) * slots) / pieces))
    : loudness.sort((a, b) => b.sum - a.sum).slice(0, pieces).map(({ slot }) => slot).sort((a, b) => a - b);
  const parts: Part[] = [];
  for (const slot of chosen) {
    const previous = parts.at(-1);
    // Neighbours become one part, without a needless cut between them.
    if (previous && Math.abs(previous.from + previous.length - slot * length) < 1e-6) previous.length += length;
    else parts.push({ from: slot * length, length });
  }
  return parts;
}
