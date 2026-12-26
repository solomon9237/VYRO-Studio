import { AUDIO_CONFIG, ENCODER_DELAY, SAMPLE_RATE } from './aac/encoder.ts';
import { BLOCK } from './aac/mdct.ts';

/** Divides evenly by 24, 25, 30 and 60 frames a second. */
const VIDEO_SCALE = 90_000;
const MOVIE_SCALE = 600;

type Part = number[] | Uint8Array;

const u8 = (...values: number[]): number[] => values;
const u16 = (...values: number[]): number[] => values.flatMap((v) => [(v >> 8) & 255, v & 255]);
const u32 = (...values: number[]): number[] => values.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const text = (value: string): number[] => [...value].map((letter) => letter.charCodeAt(0));
const zeros = (count: number): number[] => new Array<number>(count).fill(0);

function join(parts: Part[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function box(type: string, ...parts: Part[]): Uint8Array<ArrayBuffer> {
  const body = join(parts);
  return join([u32(body.length + 8), text(type), body]);
}

const full = (type: string, version: number, flags: number, ...parts: Part[]) => box(type, u32((version << 24) | flags), ...parts);

/** A long list of 32-bit numbers, which spreading into an array could not hold. */
function numbers(values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((value, i) => view.setUint32(i * 4, value));
  return out;
}

/** Shortens a list to [how many in a row, value] pairs. */
function runs(values: number[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (out.length > 0 && out.at(-1) === value) out[out.length - 2]! += 1;
    else out.push(1, value);
  }
  return out;
}

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** Samples of one track, stored in chunks as they arrive. */
class TrackData {
  sizes: number[] = [];
  chunkOffsets: number[] = [];
  chunkLengths: number[] = [];

  add(size: number, offset: number, newChunk: boolean): void {
    if (newChunk) {
      this.chunkOffsets.push(offset);
      this.chunkLengths.push(0);
    }
    this.chunkLengths[this.chunkLengths.length - 1]! += 1;
    this.sizes.push(size);
  }

  tables(description: Uint8Array, durations: number[], base: number, extra: Uint8Array[] = []): Uint8Array {
    const chunks: number[] = [];
    this.chunkLengths.forEach((length, i) => {
      if (length !== this.chunkLengths[i - 1]) chunks.push(i + 1, length, 1);
    });
    const times = runs(durations);
    const offsets = this.chunkOffsets.map((offset) => offset + base);
    const large = (offsets.at(-1) ?? 0) > 0xffffffff;
    return box(
      'stbl',
      full('stsd', 0, 0, u32(1), description),
      full('stts', 0, 0, u32(times.length / 2), numbers(times)),
      ...extra,
      full('stsc', 0, 0, u32(chunks.length / 3), numbers(chunks)),
      full('stsz', 0, 0, u32(0, this.sizes.length), numbers(this.sizes)),
      large
        ? full('co64', 0, 0, u32(offsets.length), numbers(offsets.flatMap((offset) => [Math.floor(offset / 2 ** 32), offset % 2 ** 32])))
        : full('stco', 0, 0, u32(offsets.length), numbers(offsets)),
    );
  }
}

export interface VideoFormat {
  width: number;
  height: number;
  fps: number;
}

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 };
const TRANSFERS: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const MATRICES: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };

/** Smaller pieces are gathered up to this size, then handed to the browser, which can keep them on disk. */
const PIECE_BYTES = 4_000_000;

/** Builds an MP4 file while it is being encoded, without holding all of it in memory. */
export class Mp4Writer {
  private readonly video = new TrackData();
  private readonly audio = new TrackData();
  private readonly pictureTimes: number[] = [];
  private readonly keyframes: number[] = [];
  private pieces: Blob[] = [];
  private pending: Uint8Array<ArrayBuffer>[] = [];
  private pendingBytes = 0;
  private written = 0;
  private last: TrackData | null = null;
  private config: Uint8Array | null = null;
  private color: VideoColorSpaceInit = {};
  private readonly format: VideoFormat;

  constructor(format: VideoFormat) {
    this.format = format;
  }

  private store(track: TrackData, data: Uint8Array<ArrayBuffer>): void {
    track.add(data.length, this.written, this.last !== track);
    this.last = track;
    this.written += data.length;
    this.pending.push(data);
    this.pendingBytes += data.length;
    if (this.pendingBytes < PIECE_BYTES) return;
    this.pieces.push(new Blob(this.pending));
    this.pending = [];
    this.pendingBytes = 0;
  }

  /** `time` is when the picture is shown, in seconds. Pictures must arrive in decoding order. */
  addPicture(data: Uint8Array<ArrayBuffer>, time: number, isKey: boolean): void {
    this.store(this.video, data);
    this.pictureTimes.push(Math.round(time * VIDEO_SCALE));
    if (isKey) this.keyframes.push(this.pictureTimes.length);
  }

  addSound(data: Uint8Array<ArrayBuffer>): void {
    this.store(this.audio, data);
  }

  /** The decoder settings the video encoder reports with its first picture. */
  setVideoConfig(config: Uint8Array, color: VideoColorSpaceInit = {}): void {
    this.config = config;
    this.color = color;
  }

  /** `ticks` is the length of the project. */
  finish(ticks: number): Blob {
    const header = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
    const total = this.written;
    const huge = total + 16 > 0xffffffff;
    const mdat = huge ? join([u32(1), text('mdat'), u32(Math.floor((total + 16) / 2 ** 32), (total + 16) % 2 ** 32)]) : join([u32(total + 8), text('mdat')]);
    // The index goes first so that videos start playing before they are fully downloaded.
    // Its size does not depend on the offsets inside it, so it is measured and then built again.
    const size = this.index(ticks, 0).length;
    const index = this.index(ticks, header.length + size + mdat.length);
    return new Blob([header, index, mdat, ...this.pieces, ...this.pending], { type: 'video/mp4' });
  }

  private index(ticks: number, base: number): Uint8Array<ArrayBuffer> {
    const tracks = [this.videoTrack(ticks, base)];
    if (this.audio.sizes.length > 0) tracks.push(this.audioTrack(ticks, base));
    return box(
      'moov',
      full('mvhd', 0, 0, u32(0, 0, MOVIE_SCALE, ticks, 0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
      ...tracks,
    );
  }

  private track(id: number, ticks: number, size: [number, number], edit: number, scale: number, length: number, handler: string, media: Uint8Array, tables: Uint8Array): Uint8Array {
    const isSound = handler === 'soun';
    return box(
      'trak',
      full('tkhd', 0, 3, u32(0, 0, id, 0, ticks), zeros(8), u16(0, 0, isSound ? 0x100 : 0, 0), MATRIX, u32(size[0] * 0x10000, size[1] * 0x10000)),
      box('edts', full('elst', 0, 0, u32(1, ticks, edit), u16(1, 0))),
      box(
        'mdia',
        full('mdhd', 0, 0, u32(0, 0, scale, length), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), text(handler), zeros(12), text('VYRO Studio'), u8(0)),
        box('minf', media, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), tables),
      ),
    );
  }

  private videoTrack(ticks: number, base: number): Uint8Array {
    const { width, height, fps } = this.format;
    const step = VIDEO_SCALE / fps;
    const count = this.video.sizes.length;
    const { primaries, transfer, matrix, fullRange } = this.color;
    const color = box('colr', text('nclx'), u16(PRIMARIES[primaries ?? ''] ?? 1, TRANSFERS[transfer ?? ''] ?? 1, MATRICES[matrix ?? ''] ?? 1), u8(fullRange ? 128 : 0));
    const description = box(
      'avc1',
      zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff),
      box('avcC', this.config ?? []), color,
    );
    // Some encoders send pictures out of order. Each then needs its distance from its place in the file.
    const shifts = this.pictureTimes.map((time, i) => time - i * step);
    const earliest = Math.min(0, shifts.reduce((low, shift) => Math.min(low, shift), 0));
    const extra = [full('stss', 0, 0, u32(this.keyframes.length), numbers(this.keyframes))];
    if (shifts.some((shift) => shift !== 0)) {
      const offsets = runs(shifts.map((shift) => shift - earliest));
      extra.unshift(full('ctts', 0, 0, u32(offsets.length / 2), numbers(offsets)));
    }
    const tables = this.video.tables(description, new Array<number>(count).fill(step), base, extra);
    return this.track(1, ticks, [width, height], -earliest, VIDEO_SCALE, count * step, 'vide', full('vmhd', 0, 1, zeros(8)), tables);
  }

  private audioTrack(ticks: number, base: number): Uint8Array {
    const count = this.audio.sizes.length;
    const heaviest = this.audio.sizes.reduce((most, size) => Math.max(most, size), 0);
    const average = Math.round((this.audio.sizes.reduce((sum, size) => sum + size, 0) * 8 * SAMPLE_RATE) / (count * BLOCK));
    const field = (tag: number, ...parts: Part[]) => {
      const body = join(parts);
      return join([u8(tag, 0x80, 0x80, 0x80, body.length), body]);
    };
    const esds = full(
      'esds', 0, 0,
      field(3, u16(2), u8(0), field(4, u8(0x40, 0x15), u8((heaviest >> 16) & 255, (heaviest >> 8) & 255, heaviest & 255), u32(average, average), field(5, AUDIO_CONFIG)), field(6, u8(2))),
    );
    const description = box('mp4a', zeros(6), u16(1), zeros(8), u16(2, 16, 0, 0), u32(SAMPLE_RATE * 0x10000), esds);
    const tables = this.audio.tables(description, new Array<number>(count).fill(BLOCK), base);
    // The edit skips the silence the encoder adds, so sound and picture start together.
    return this.track(2, ticks, [0, 0], ENCODER_DELAY, SAMPLE_RATE, count * BLOCK, 'soun', full('smhd', 0, 0, zeros(4)), tables);
  }
}
