import { BLOCK, spectrumOf } from './mdct.ts';
import { SCALE_TABLE, SPECTRUM_TABLES } from './tables.ts';

/**
 * A small AAC-LC encoder for 48 kHz stereo.
 *
 * MP4 files need AAC sound, but Firefox, desktop Linux and iPhones before iOS 26
 * have no encoder for it. This one runs everywhere, so every export sounds the same.
 * It keeps to long blocks, which is simple and works well at 128 kbps and above.
 */
export const SAMPLE_RATE = 48_000;

/** Samples of silence the format adds before the first real one. */
export const ENCODER_DELAY = BLOCK;

/** Tells players the format: AAC-LC, 48 kHz, two channels. */
export const AUDIO_CONFIG = Uint8Array.of(0x11, 0x90);

/** Edges of the frequency bands that share a step size, at 48 kHz. */
const EDGES = [
  0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 88, 96, 108, 120, 132, 144, 160, 176, 196, 216, 240, 264, 292,
  320, 352, 384, 416, 448, 480, 512, 544, 576, 608, 640, 672, 704, 736, 768, 800, 832, 864, 896, 928, 1024,
];

interface Codebook {
  id: number;
  size: 2 | 4;
  /** Largest value it can hold. The last one can hold anything, by adding extra bits. */
  max: number;
  signed: boolean;
}

const book = (id: number, size: 2 | 4, max: number, signed: boolean): Codebook => ({ id, size, max, signed });
const BOOKS: Codebook[] = [
  book(1, 4, 1, true), book(2, 4, 1, true), book(3, 4, 2, false), book(4, 4, 2, false), book(5, 2, 4, true), book(6, 2, 4, true),
  book(7, 2, 7, false), book(8, 2, 7, false), book(9, 2, 12, false), book(10, 2, 12, false), book(11, 2, 16, false),
];
const ESCAPE = 16;
const LARGEST = 8191;

class BitWriter {
  private bytes = new Uint8Array(2048);
  private length = 0;

  write(value: number, count: number): void {
    for (let bit = count - 1; bit >= 0; bit -= 1) {
      const index = this.length >> 3;
      if ((value >>> bit) & 1) this.bytes[index] = this.bytes[index]! | (0x80 >> (this.length & 7));
      this.length += 1;
    }
  }

  finish(): Uint8Array<ArrayBuffer> {
    return this.bytes.slice(0, (this.length + 7) >> 3);
  }
}

/** Where a group of values sits in its codebook. */
function indexOf({ size, max, signed }: Codebook, values: Int32Array, at: number): number {
  const base = signed ? max * 2 + 1 : max + 1;
  let index = 0;
  for (let i = 0; i < size; i += 1) {
    const value = values[at + i]!;
    index = index * base + (signed ? value + max : Math.min(max, Math.abs(value)));
  }
  return index;
}

const log2 = (value: number): number => 31 - Math.clz32(value);

/** Bits needed to write lines [from, to) with this codebook. */
function costOf(codebook: Codebook, values: Int32Array, from: number, to: number): number {
  const { lengths } = SPECTRUM_TABLES[codebook.id - 1]!;
  let bits = 0;
  for (let i = from; i < to; i += codebook.size) {
    bits += lengths[indexOf(codebook, values, i)]!;
    if (codebook.signed) continue;
    for (let j = i; j < i + codebook.size; j += 1) {
      const size = Math.abs(values[j]!);
      if (size > 0) bits += 1;
      if (codebook.id === 11 && size >= ESCAPE) bits += 2 * log2(size) - 3;
    }
  }
  return bits;
}

function writeLines(out: BitWriter, codebook: Codebook, values: Int32Array, from: number, to: number): void {
  const { codes, lengths } = SPECTRUM_TABLES[codebook.id - 1]!;
  for (let i = from; i < to; i += codebook.size) {
    const index = indexOf(codebook, values, i);
    out.write(codes[index]!, lengths[index]!);
    if (codebook.signed) continue;
    for (let j = i; j < i + codebook.size; j += 1) if (values[j] !== 0) out.write(values[j]! < 0 ? 1 : 0, 1);
    if (codebook.id !== 11) continue;
    for (let j = i; j < i + codebook.size; j += 1) {
      const size = Math.abs(values[j]!);
      if (size < ESCAPE) continue;
      const extra = log2(size);
      out.write((1 << (extra - 3)) - 2, extra - 3);
      out.write(size - (1 << extra), extra);
    }
  }
}

/** One channel, ready to write: quantized lines, and a scale and codebook for each band. */
interface Channel {
  values: Int32Array;
  scales: Int16Array;
  books: Uint8Array;
  bits: number;
}

const createChannel = (): Channel => ({ values: new Int32Array(BLOCK), scales: new Int16Array(49), books: new Uint8Array(49), bits: 0 });

/** Neighbouring bands may differ by at most this much. */
const MAX_STEP = 60;

function quantize(spectrum: Float64Array, noise: Float64Array, looseness: number, bands: number, out: Channel): void {
  const { values, scales, books } = out;
  values.fill(0);
  let bits = 8 + 3;
  let previous: number | null = null;
  let section = -1;
  for (let band = 0; band < bands; band += 1) {
    const from = EDGES[band]!;
    const to = EDGES[band + 1]!;
    let form = 0;
    let peak = 0;
    let energy = 0;
    for (let i = from; i < to; i += 1) {
      const size = Math.abs(spectrum[i]!);
      form += Math.sqrt(size);
      energy += size * size;
      if (size > peak) peak = size;
    }
    // Adding rather than multiplying raises the quietest limits most, which spreads the damage evenly.
    const allowed = (noise[band]! ** 0.25 + looseness) ** 4;
    books[band] = 0;
    if (energy > allowed && peak > 0) {
      // The step at which rounding leaves about as much noise as is allowed.
      let scale = Math.floor(8.8585 * (Math.log10(6.75 * allowed) - Math.log10(form)));
      scale = Math.max(scale, Math.ceil(16 / 3 * Math.log2(peak ** 0.75 / LARGEST)));
      if (previous !== null) scale = Math.min(previous + MAX_STEP, Math.max(previous - MAX_STEP, scale));
      scale = Math.min(155, Math.max(-100, scale));
      const factor = 2 ** ((-3 / 16) * scale);
      let largest = 0;
      for (let i = from; i < to; i += 1) {
        const line = spectrum[i]!;
        const size = Math.min(LARGEST, Math.floor(Math.abs(line) ** 0.75 * factor + 0.4054));
        values[i] = line < 0 ? -size : size;
        if (size > largest) largest = size;
      }
      if (largest > 0) {
        let best = Infinity;
        for (const codebook of BOOKS) {
          if (largest > codebook.max && codebook.id !== 11) continue;
          // Only the two smallest that fit are worth trying.
          if (codebook.id !== 11 && codebook.max > smallestMax(largest)) break;
          const cost = costOf(codebook, values, from, to);
          if (cost < best) {
            best = cost;
            books[band] = codebook.id;
          }
        }
        bits += best + SCALE_TABLE.lengths[(previous === null ? 0 : scale - previous) + 60]!;
        scales[band] = scale;
        previous = scale;
      }
    }
    if (books[band] !== section) bits += 9;
    section = books[band]!;
  }
  out.bits = bits;
}

const smallestMax = (largest: number): number => (largest <= 1 ? 1 : largest <= 2 ? 2 : largest <= 4 ? 4 : largest <= 7 ? 7 : largest <= 12 ? 12 : 16);

function writeChannel(out: BitWriter, { values, scales, books }: Channel, bands: number): void {
  const first = books.subarray(0, bands).findIndex((id) => id > 0);
  let previous = first === -1 ? 0 : scales[first]!;
  out.write(previous + 100, 8);
  for (let band = 0; band < bands;) {
    let end = band + 1;
    while (end < bands && books[end] === books[band]) end += 1;
    out.write(books[band]!, 4);
    let length = end - band;
    for (; length >= 31; length -= 31) out.write(31, 5);
    out.write(length, 5);
    band = end;
  }
  for (let band = 0; band < bands; band += 1) {
    if (books[band] === 0) continue;
    const index = scales[band]! - previous + 60;
    out.write(SCALE_TABLE.codes[index]!, SCALE_TABLE.lengths[index]!);
    previous = scales[band]!;
  }
  // No pulses, noise shaping or gain control.
  out.write(0, 3);
  for (let band = 0; band < bands; band += 1) {
    const codebook = BOOKS[books[band]! - 1];
    if (codebook) writeLines(out, codebook, values, EDGES[band]!, EDGES[band + 1]!);
  }
}

/** The threshold of hearing in each band, for a player set so that full scale is loud. */
const QUIET = EDGES.slice(1).map((edge, band) => {
  const khz = Math.max(0.05, ((edge + EDGES[band]!) / 2) * (SAMPLE_RATE / 2 / BLOCK) / 1000);
  const level = 3.64 * khz ** -0.8 - 6.5 * Math.exp(-0.6 * (khz - 3.3) ** 2) + 0.001 * khz ** 4;
  return 10 ** (Math.min(60, level) / 10) * (edge - EDGES[band]!) * 8;
});

/** Noise this far below a band's own sound is hidden by it. */
const MASKING = 10 ** -2.9;
const SPREAD_UP = 10 ** -1.5;
const SPREAD_DOWN = 10 ** -3;

/** How much noise each band can hide. `before` holds the last block's answer, which limits smearing before a sudden sound. */
function hiddenNoise(spectrum: Float64Array, before: Float64Array, out: Float64Array): void {
  for (let band = 0; band < 49; band += 1) {
    let energy = 0;
    for (let i = EDGES[band]!; i < EDGES[band + 1]!; i += 1) energy += spectrum[i]! ** 2;
    out[band] = energy * MASKING;
  }
  for (let band = 1; band < 49; band += 1) out[band] = Math.max(out[band]!, out[band - 1]! * SPREAD_UP);
  for (let band = 47; band >= 0; band -= 1) out[band] = Math.max(out[band]!, out[band + 1]! * SPREAD_DOWN);
  for (let band = 0; band < 49; band += 1) {
    const own = Math.max(out[band]!, QUIET[band]!);
    out[band] = Math.max(QUIET[band]!, Math.min(own, before[band]! * 8));
    before[band] = own;
  }
}

export class AacEncoder {
  private readonly budget: number;
  private readonly bands: number;
  private readonly before: [Float32Array, Float32Array] = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
  private readonly spectra = Array.from({ length: 4 }, () => new Float64Array(BLOCK));
  private readonly noise = Array.from({ length: 4 }, () => new Float64Array(49));
  private readonly noiseBefore = Array.from({ length: 4 }, () => new Float64Array(49).fill(Infinity));
  private readonly channels: [Channel, Channel] = [createChannel(), createChannel()];

  constructor(bitrate: number) {
    this.budget = Math.min(12_000, Math.floor((bitrate * BLOCK) / SAMPLE_RATE)) - 40;
    // Fewer bits are better spent on what can be heard clearly.
    const highest = bitrate < 160_000 ? 16_000 : bitrate < 224_000 ? 18_500 : 20_500;
    this.bands = EDGES.findIndex((edge) => edge * (SAMPLE_RATE / 2 / BLOCK) >= highest);
  }

  /** Encodes the next 1024 samples of each channel, from -1 to 1. Finish with one block of silence. */
  encode(left: Float32Array, right: Float32Array): Uint8Array<ArrayBuffer> {
    const [l, r, mid, side] = this.spectra as [Float64Array, Float64Array, Float64Array, Float64Array];
    [left, right].forEach((samples, channel) => {
      const scaled = Float32Array.from(samples, (sample) => sample * 32767);
      spectrumOf(this.before[channel]!, scaled, this.spectra[channel]!);
      this.before[channel] = scaled;
    });
    for (let i = 0; i < BLOCK; i += 1) {
      mid[i] = (l[i]! + r[i]!) / 2;
      side[i] = (l[i]! - r[i]!) / 2;
    }
    this.spectra.forEach((spectrum, i) => hiddenNoise(spectrum, this.noiseBefore[i]!, this.noise[i]!));

    // Most sound is nearly the same on both sides, and is then cheaper as a sum and a difference.
    let apart = 0;
    let together = 0;
    for (let i = 0; i < EDGES[this.bands]!; i += 1) {
      apart += Math.log2(1 + Math.abs(l[i]!)) + Math.log2(1 + Math.abs(r[i]!));
      together += Math.log2(1 + Math.abs(mid[i]!)) + Math.log2(1 + Math.abs(side[i]!));
    }
    const joint = together < apart;
    const [first, second] = joint ? [2, 3] : [0, 1];
    if (joint) {
      // Noise in the sum reaches both ears, so neither side may hide it with sound the other lacks.
      const [nl, nr, nm, ns] = this.noise as [Float64Array, Float64Array, Float64Array, Float64Array];
      for (let band = 0; band < 49; band += 1) nm[band] = ns[band] = Math.min(nl[band]!, nr[band]!) / 2;
    }

    const attempt = (looseness: number): number => {
      quantize(this.spectra[first]!, this.noise[first]!, looseness, this.bands, this.channels[0]);
      quantize(this.spectra[second]!, this.noise[second]!, looseness, this.bands, this.channels[1]);
      return this.channels[0].bits + this.channels[1].bits;
    };
    // The least noise that fits the budget. Quiet passages fit at once and use fewer bits.
    if (attempt(0) > this.budget) {
      let low = -2;
      let high = 13;
      for (let i = 0; i < 9; i += 1) {
        const middle = (low + high) / 2;
        if (attempt(2 ** middle) > this.budget) low = middle;
        else high = middle;
      }
      attempt(2 ** high);
    }

    const out = new BitWriter();
    out.write(1, 3); // a pair of channels
    out.write(0, 4);
    out.write(1, 1); // that share one block layout
    out.write(0, 1 + 2 + 1); // one long block with a sine window
    out.write(this.bands, 6);
    out.write(0, 1);
    out.write(joint ? 2 : 0, 2);
    writeChannel(out, this.channels[0], this.bands);
    writeChannel(out, this.channels[1], this.bands);
    out.write(7, 3); // end of block
    return out.finish();
  }
}
