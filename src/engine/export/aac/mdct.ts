/** Spectrum lines in one block of sound. */
export const BLOCK = 1024;
const HALF = BLOCK / 2;

const windowCurve = Float64Array.from({ length: BLOCK * 2 }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / (BLOCK * 2)));
const twist = (n: number): [number, number] => {
  const angle = (-Math.PI * (n + 1 / 8)) / BLOCK;
  return [Math.cos(angle), Math.sin(angle)];
};
const twistRe = Float64Array.from({ length: HALF }, (_, n) => twist(n)[0]);
const twistIm = Float64Array.from({ length: HALF }, (_, n) => twist(n)[1]);
const rootRe = Float64Array.from({ length: HALF / 2 }, (_, n) => Math.cos((-2 * Math.PI * n) / HALF));
const rootIm = Float64Array.from({ length: HALF / 2 }, (_, n) => Math.sin((-2 * Math.PI * n) / HALF));
const reversed = Uint16Array.from({ length: HALF }, (_, n) => {
  let out = 0;
  for (let bit = 1, value = n; bit < HALF; bit <<= 1, value >>= 1) out = (out << 1) | (value & 1);
  return out;
});

const re = new Float64Array(HALF);
const im = new Float64Array(HALF);
const folded = new Float64Array(BLOCK);

function transform(): void {
  for (let size = 2; size <= HALF; size *= 2) {
    const half = size / 2;
    const stride = HALF / size;
    for (let start = 0; start < HALF; start += size) {
      for (let i = 0; i < half; i += 1) {
        const a = start + i;
        const b = a + half;
        const wr = rootRe[i * stride]!;
        const wi = rootIm[i * stride]!;
        const br = re[b]! * wr - im[b]! * wi;
        const bi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - br;
        im[b] = im[a]! - bi;
        re[a] = re[a]! + br;
        im[a] = im[a]! + bi;
      }
    }
  }
}

/** Turns two blocks of samples into one block of spectrum (a windowed MDCT, scaled as AAC expects). */
export function spectrumOf(before: Float32Array, after: Float32Array, out: Float64Array): void {
  // Folding the quarters together leaves a DCT-IV, which a half-size FFT can do.
  for (let n = 0; n < HALF; n += 1) {
    const last = BLOCK - 1 - n;
    folded[n] = -(after[HALF - 1 - n]! * windowCurve[BLOCK + HALF - 1 - n]!) - after[HALF + n]! * windowCurve[BLOCK + HALF + n]!;
    folded[HALF + n] = before[n]! * windowCurve[n]! - before[last]! * windowCurve[last]!;
  }
  for (let n = 0; n < HALF; n += 1) {
    const a = folded[2 * n]!;
    const b = folded[BLOCK - 1 - 2 * n]!;
    const to = reversed[n]!;
    re[to] = a * twistRe[n]! - b * twistIm[n]!;
    im[to] = a * twistIm[n]! + b * twistRe[n]!;
  }
  transform();
  for (let k = 0; k < HALF; k += 1) {
    out[2 * k] = 2 * (re[k]! * twistRe[k]! - im[k]! * twistIm[k]!);
    out[BLOCK - 1 - 2 * k] = -2 * (re[k]! * twistIm[k]! + im[k]! * twistRe[k]!);
  }
}
