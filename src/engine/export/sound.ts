import { gainAt, isReversed, isTimed } from '../../core/source.ts';
import type { TimedClip } from '../../core/source.ts';
import { TICKS_PER_SECOND } from '../../core/time.ts';
import type { Project } from '../../types/project.ts';
import { SAMPLE_RATE } from './aac/encoder.ts';
import type { Mp4Track } from './mp4Reader.ts';

type Stereo = [left: Float32Array, right: Float32Array];

const stereo = (length: number): Stereo => [new Float32Array(length), new Float32Array(length)];

/** Sound from a file, at the file's own rate. Moments outside the file are silent. */
interface SoundSource {
  rate: number;
  read: (from: number, count: number) => Promise<Stereo>;
}

const decode = (data: ArrayBuffer, rate: number): Promise<AudioBuffer> => new OfflineAudioContext(2, 1, rate).decodeAudioData(data);

function copyInto(target: Stereo, buffer: AudioBuffer, from: number, at: number, count: number): void {
  for (const side of [0, 1] as const) {
    const samples = buffer.getChannelData(Math.min(side, buffer.numberOfChannels - 1));
    const start = Math.max(0, from);
    const end = Math.min(samples.length, from + count);
    if (end > start) target[side].set(samples.subarray(start, end), at + start - from);
  }
}

/** Decodes the whole file at once. Simple, but long files need a lot of memory. */
async function wholeFile(file: Blob): Promise<SoundSource> {
  const buffer = await decode(await file.arrayBuffer(), SAMPLE_RATE);
  return {
    rate: SAMPLE_RATE,
    read: async (from, count) => {
      const out = stereo(count);
      copyInto(out, buffer, from, 0, count);
      return out;
    },
  };
}

const FRAME = 1024;
const FRAMES_AT_ONCE = 400;
/** Decoded first and thrown away, because AAC needs the frames before to be exact. */
const WARM_UP = 3;
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/** Decodes AAC from an MP4 a few seconds at a time, so a long video needs little memory. */
function aacTrack(file: Blob, track: Mp4Track): SoundSource | null {
  const [first = 0, second = 0] = track.config ?? [];
  const type = first >> 3;
  const rateIndex = ((first & 7) << 1) | (second >> 7);
  const channels = (second >> 3) & 15;
  const rate = RATES[rateIndex];
  if (type !== 2 || !rate || channels < 1 || channels > 2) return null;

  /** Adds the small header that lets each frame stand alone. */
  const wrap = async (from: number, to: number): Promise<ArrayBuffer> => {
    const parts: Uint8Array[] = [];
    let total = 0;
    const start = track.offsets.subarray(from, to).reduce((low, offset) => Math.min(low, offset), Infinity);
    let end = 0;
    for (let i = from; i < to; i += 1) end = Math.max(end, track.offsets[i]! + track.sizes[i]!);
    // Sound is spread between the pictures. Only read across them when that is not wasteful.
    const block = end - start < 30_000_000 ? new Uint8Array(await file.slice(start, end).arrayBuffer()) : null;
    for (let i = from; i < to; i += 1) {
      const offset = track.offsets[i]!;
      const size = track.sizes[i]!;
      const data = block ? block.subarray(offset - start, offset - start + size) : new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
      const length = size + 7;
      parts.push(Uint8Array.of(0xff, 0xf1, (1 << 6) | (rateIndex << 2) | (channels >> 2), ((channels & 3) << 6) | (length >> 11), (length >> 3) & 255, ((length & 7) << 5) | 31, 0xfc), data);
      total += length;
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out.buffer;
  };

  const begin = Math.round(track.times[0]! * rate);
  const chunks = new Map<number, Promise<{ buffer: AudioBuffer; from: number }>>();
  const chunk = (index: number) => {
    let found = chunks.get(index);
    if (!found) {
      const from = Math.max(0, index * FRAMES_AT_ONCE - WARM_UP);
      const to = Math.min(track.sizes.length, (index + 1) * FRAMES_AT_ONCE);
      found = wrap(from, to).then((data) => decode(data, rate)).then((buffer) => {
        // Some decoders drop the first moments. What is left ends where it should.
        const missing = Math.max(0, (to - from) * FRAME - buffer.length);
        return { buffer, from: from * FRAME + missing };
      });
      chunks.set(index, found);
      // Reading only moves forwards, so older parts can go.
      for (const old of chunks.keys()) if (old < index - 1) chunks.delete(old);
    }
    return found;
  };
  return {
    rate,
    read: async (from, count) => {
      const out = stereo(count);
      const start = from - begin;
      const size = FRAMES_AT_ONCE * FRAME;
      const last = Math.min(Math.ceil(track.sizes.length / FRAMES_AT_ONCE) - 1, Math.floor((start + count - 1) / size));
      for (let index = Math.max(0, Math.floor(start / size)); index <= last; index += 1) {
        const { buffer, from: bufferStart } = await chunk(index);
        const a = Math.max(start, index * size);
        const b = Math.min(start + count, (index + 1) * size);
        copyInto(out, buffer, a - bufferStart, a - start, b - a);
      }
      return out;
    },
  };
}

export async function openSound(file: Blob, tracks: Mp4Track[]): Promise<SoundSource | null> {
  const track = tracks.find(({ kind }) => kind === 'audio');
  const source = track && aacTrack(file, track);
  if (source) {
    try {
      await source.read(0, 1);
      return source;
    } catch {
      // Fall through to the slower way.
    }
  }
  // An MP4 whose tracks are all known and silent needs no attempt.
  if (!track && tracks.length > 0) return null;
  try {
    return await wholeFile(file);
  } catch {
    // Videos without sound cannot be decoded as sound. Anything else already played in the preview.
    return null;
  }
}

const TAPS = 16;
const PHASES = 256;
/** A windowed sinc for reading between samples without adding hiss or dullness. */
const KERNEL = Float32Array.from({ length: TAPS * (PHASES + 1) }, (_, i) => {
  const x = (i % TAPS) - TAPS / 2 + 1 - Math.floor(i / TAPS) / PHASES;
  const window = Math.abs(x) >= TAPS / 2 ? 0 : Math.cos((Math.PI * x) / TAPS) ** 2;
  return (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * window;
});

/** Reads a source at 48 kHz, starting from a time in seconds. */
async function resampled(source: SoundSource, start: number, from: number, count: number): Promise<Stereo> {
  const ratio = source.rate / SAMPLE_RATE;
  const origin = start * source.rate;
  if (ratio === 1) return source.read(Math.round(origin) + from, count);
  const first = Math.floor(origin + from * ratio) - TAPS;
  const input = await source.read(first, Math.ceil(count * ratio) + TAPS * 2 + 2);
  const out = stereo(count);
  for (let i = 0; i < count; i += 1) {
    const position = origin + (from + i) * ratio - first;
    const whole = Math.floor(position);
    const row = Math.round((position - whole) * PHASES) * TAPS;
    for (const side of [0, 1] as const) {
      const samples = input[side];
      let sum = 0;
      for (let tap = 0; tap < TAPS; tap += 1) sum += samples[whole + tap - TAPS / 2 + 1]! * KERNEL[row + tap]!;
      out[side][i] = sum;
    }
  }
  return out;
}

const HOP = 960;
const SEARCH = 480;
const fadeIn = Float32Array.from({ length: HOP }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / (HOP * 2)) ** 2);

/** Plays a clip's part of its file from start to end, faster or slower without changing pitch. */
class ClipSound {
  private readonly source: SoundSource;
  private readonly clip: TimedClip;
  /** For changed speed: sound made but not yet used, and where the last piece came from. */
  private ready: Stereo = stereo(0);
  private pieces = 0;
  private last = 0;

  constructor(source: SoundSource, clip: TimedClip) {
    this.source = source;
    this.clip = clip;
  }

  private from(sample: number, count: number): Promise<Stereo> {
    return resampled(this.source, this.clip.sourceStart / TICKS_PER_SECOND, sample, count);
  }

  /** `done` is how many samples of the clip have been read already. */
  async next(done: number, count: number): Promise<Stereo> {
    if (this.clip.speed === 1) return this.from(done, count);
    while (this.ready[0].length < count) await this.stretch();
    const out: Stereo = [this.ready[0].slice(0, count), this.ready[1].slice(0, count)];
    this.ready = [this.ready[0].slice(count), this.ready[1].slice(count)];
    return out;
  }

  /**
   * Lays short overlapping pieces closer together or further apart. Each is nudged to
   * where its wave lines up with the one before, which keeps voices natural.
   */
  private async stretch(): Promise<void> {
    const ideal = Math.round(this.pieces * HOP * this.clip.speed);
    let position = ideal;
    let tail = stereo(HOP);
    if (this.pieces > 0) {
      const follows = this.last + HOP;
      tail = await this.from(follows, HOP);
      const near = await this.from(ideal - SEARCH, HOP + SEARCH * 2);
      let best = -Infinity;
      // Coarse steps first, then every sample around the best.
      const score = (shift: number): number => {
        let sum = 0;
        let energy = 1e-6;
        for (let i = 0; i < HOP; i += 4) {
          const sample = near[0][shift + i]! + near[1][shift + i]!;
          sum += sample * (tail[0][i]! + tail[1][i]!);
          energy += sample * sample;
        }
        return sum / Math.sqrt(energy);
      };
      let shift = SEARCH;
      for (let s = 0; s <= SEARCH * 2; s += 8) {
        const value = score(s);
        if (value > best) [best, shift] = [value, s];
      }
      for (let s = Math.max(0, shift - 7), end = Math.min(SEARCH * 2, shift + 7); s <= end; s += 1) {
        const value = score(s);
        if (value > best) [best, shift] = [value, s];
      }
      position = ideal - SEARCH + shift;
    }
    const piece = await this.from(position, HOP);
    const joined = stereo(this.ready[0].length + HOP);
    for (const side of [0, 1] as const) {
      joined[side].set(this.ready[side]);
      for (let i = 0; i < HOP; i += 1) {
        const mixed = this.pieces === 0 ? piece[side][i]! : piece[side][i]! * fadeIn[i]! + tail[side][i]! * (1 - fadeIn[i]!);
        joined[side][this.ready[side].length + i] = mixed;
      }
    }
    this.ready = joined;
    this.last = position;
    this.pieces += 1;
  }
}

const SAMPLES_PER_TICK = SAMPLE_RATE / TICKS_PER_SECOND;
/** Volume is worked out this often and joined with straight lines, so fades have no steps. */
const GAIN_STEP = 80;

export const audibleClips = (project: Project): TimedClip[] => {
  const muted = new Set(project.tracks.filter((track) => track.muted).map((track) => track.id));
  return project.clips.filter(isTimed).filter((clip) => !muted.has(clip.trackId) && clip.volume > 0 && !isReversed(clip));
};

/** Adds every clip together at the levels heard in the preview. Must be read from start to end. */
export class SoundMixer {
  private readonly clips: TimedClip[];
  private readonly open: (mediaId: string) => Promise<SoundSource | null>;
  private readonly players = new Map<string, Promise<ClipSound | null>>();

  constructor(project: Project, open: (mediaId: string) => Promise<SoundSource | null>) {
    this.clips = audibleClips(project);
    this.open = open;
  }

  async read(from: number, count: number): Promise<Stereo> {
    const out = stereo(count);
    for (const clip of this.clips) {
      const start = clip.start * SAMPLES_PER_TICK;
      const end = start + clip.duration * SAMPLES_PER_TICK;
      if (end <= from) this.players.delete(clip.id);
      const a = Math.max(from, start);
      const b = Math.min(from + count, end);
      if (b <= a) continue;
      let player = this.players.get(clip.id);
      if (!player) {
        player = this.open(clip.mediaId).then((source) => source && new ClipSound(source, clip));
        this.players.set(clip.id, player);
      }
      const samples = await (await player)?.next(a - start, b - a);
      if (!samples) continue;
      for (let i = 0; i < b - a; i += GAIN_STEP) {
        const here = gainAt(clip, (a + i) / SAMPLES_PER_TICK);
        const next = Math.min(end - 1, a + i + GAIN_STEP);
        const step = (gainAt(clip, next / SAMPLES_PER_TICK) - here) / GAIN_STEP;
        for (let j = i, last = Math.min(b - a, i + GAIN_STEP); j < last; j += 1) {
          const gain = here + step * (j - i);
          out[0][a - from + j]! += samples[0][j]! * gain;
          out[1][a - from + j]! += samples[1][j]! * gain;
        }
      }
    }
    for (const side of out) for (let i = 0; i < count; i += 1) side[i] = Math.max(-1, Math.min(1, side[i]!));
    return out;
  }
}
