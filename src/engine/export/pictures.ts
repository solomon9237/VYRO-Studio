import type { Mp4Track } from './mp4Reader.ts';

/** Gives the exact picture at any moment of a file. */
export interface PictureReader {
  at: (seconds: number) => Promise<CanvasImageSource | null>;
  close: () => void;
}

/** Decoders stop when too many of their pictures are held, so few are kept waiting. */
const MAX_WAITING = 3;
const MAX_QUEUED = 8;
const STUCK_MS = 15_000;

/** Reads pictures through the browser's decoder. Fast, because each one is decoded once. */
export class DecodedPictures implements PictureReader {
  private readonly file: Blob;
  private readonly track: Mp4Track;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private decoder: VideoDecoder | null = null;
  private waiting: VideoFrame[] = [];
  /** The next sample to decode, and the time of the picture on the canvas. */
  private cursor = 0;
  private shown = -Infinity;
  private ended = false;
  private failure: Error | null = null;
  private wake: (() => void) | null = null;
  private store: { start: number; data: Uint8Array } = { start: 0, data: new Uint8Array() };

  private constructor(file: Blob, track: Mp4Track, limit: number) {
    this.file = file;
    this.track = track;
    const sideways = track.rotation % 180 !== 0;
    const width = sideways ? track.height : track.width;
    const height = sideways ? track.width : track.height;
    const scale = Math.min(1, limit / Math.max(width, height));
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('No drawing surface');
    this.ctx = ctx;
  }

  /** Null when this browser cannot decode the track. `limit` is the longest side worth keeping. */
  static async open(file: Blob, track: Mp4Track, limit: number): Promise<DecodedPictures | null> {
    if (typeof VideoDecoder === 'undefined' || !track.width || !track.isKey.includes(1)) return null;
    const support = await VideoDecoder.isConfigSupported(DecodedPictures.settings(track)).catch(() => null);
    return support?.supported ? new DecodedPictures(file, track, limit) : null;
  }

  private static settings({ codec, config, width, height }: Mp4Track): VideoDecoderConfig {
    return { codec, codedWidth: width, codedHeight: height, ...(config ? { description: config } : {}) };
  }

  /** The last keyframe at or before this moment. */
  private keyBefore(seconds: number): number {
    const { times, isKey } = this.track;
    let best = isKey.indexOf(1);
    for (let i = best; i < times.length; i += 1) {
      if (!isKey[i]) continue;
      if (times[i]! > seconds) break;
      best = i;
    }
    return best;
  }

  private restart(from: number): void {
    for (const frame of this.waiting) frame.close();
    this.waiting = [];
    if (this.decoder?.state !== 'configured') {
      this.decoder = new VideoDecoder({
        output: (frame) => {
          this.waiting.push(frame);
          this.wake?.();
        },
        error: (error) => {
          this.failure = error;
          this.wake?.();
        },
      });
      this.decoder.addEventListener('dequeue', () => this.wake?.());
    } else this.decoder.reset();
    this.decoder.configure(DecodedPictures.settings(this.track));
    this.cursor = from;
    this.shown = -Infinity;
    this.ended = false;
  }

  private async sample(index: number): Promise<Uint8Array> {
    const start = this.track.offsets[index]!;
    const end = start + this.track.sizes[index]!;
    const { store } = this;
    if (start < store.start || end > store.start + store.data.length) {
      // Reading a few megabytes at a time is far quicker than one picture at a time.
      const data = new Uint8Array(await this.file.slice(start, Math.max(end, start + 4_000_000)).arrayBuffer());
      this.store = { start, data };
    }
    return this.store.data.subarray(start - this.store.start, end - this.store.start);
  }

  private draw(frame: VideoFrame): void {
    const { ctx, canvas, track } = this;
    const sideways = track.rotation % 180 !== 0;
    const width = sideways ? canvas.height : canvas.width;
    const height = sideways ? canvas.width : canvas.height;
    ctx.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2);
    ctx.rotate((track.rotation * Math.PI) / 180);
    ctx.drawImage(frame, -width / 2, -height / 2, width, height);
    this.shown = frame.timestamp / 1e6;
    frame.close();
  }

  async at(seconds: number): Promise<CanvasImageSource | null> {
    const { track } = this;
    const time = Math.max(seconds, 0) + 1e-4;
    const key = this.keyBefore(time);
    // Going back needs a fresh start. So does skipping ahead past a later keyframe.
    if (!this.decoder || time < this.shown || key > this.cursor) this.restart(key);

    let next: VideoFrame | undefined;
    for (;;) {
      if (this.failure) throw this.failure;
      while (this.waiting[0] && this.waiting[0].timestamp / 1e6 <= time) {
        next?.close();
        next = this.waiting.shift();
      }
      // A later picture proves that no better one is still to come.
      if (this.waiting.length > 0 || this.ended) break;
      const decoder = this.decoder;
      if (!decoder) break;
      if (this.cursor < track.times.length && decoder.decodeQueueSize < MAX_QUEUED && this.waiting.length < MAX_WAITING) {
        const index = this.cursor;
        const data = await this.sample(index);
        decoder.decode(new EncodedVideoChunk({ type: track.isKey[index] ? 'key' : 'delta', timestamp: Math.round(track.times[index]! * 1e6), data }));
        this.cursor += 1;
      } else if (this.cursor >= track.times.length) {
        await decoder.flush();
        this.ended = true;
      } else {
        await this.progress();
      }
    }
    if (next) this.draw(next);
    // Some files start a moment late. Their first picture stands in until then.
    else if (this.shown === -Infinity && this.waiting[0]) this.draw(this.waiting.shift()!);
    return this.shown === -Infinity ? null : this.canvas;
  }

  private progress(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The video decoder stopped responding.')), STUCK_MS);
      this.wake = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
    });
  }

  close(): void {
    for (const frame of this.waiting) frame.close();
    this.waiting = [];
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
  }
}

/** Reads pictures by moving the browser's own player. Slower, but works for every file it can play. */
export class SoughtPictures implements PictureReader {
  private readonly element = document.createElement('video');
  private readonly url: string;
  private ready: Promise<void> | null = null;

  constructor(url: string) {
    this.url = url;
  }

  private event(name: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('A video stopped responding.')), STUCK_MS);
      const done = (finish: () => void) => () => {
        clearTimeout(timer);
        finish();
      };
      this.element.addEventListener(name, done(resolve), { once: true });
      this.element.addEventListener('error', done(() => reject(new Error('A video could not be read.'))), { once: true });
    });
  }

  async at(seconds: number): Promise<CanvasImageSource | null> {
    this.ready ??= (() => {
      this.element.muted = true;
      this.element.playsInline = true;
      this.element.preload = 'auto';
      const loaded = this.event('loadeddata');
      this.element.src = this.url;
      return loaded;
    })();
    await this.ready;
    const target = seconds + 0.001;
    if (Math.abs(this.element.currentTime - target) > 0.0005) {
      const sought = this.event('seeked');
      this.element.currentTime = target;
      await sought;
    }
    return this.element;
  }

  close(): void {
    this.element.removeAttribute('src');
    this.element.load();
  }
}

const CHUNK = 10;

/** For reversed clips: reads a short stretch forwards, then hands it out backwards. */
export class BackwardPictures implements PictureReader {
  private readonly inner: PictureReader;
  private readonly step: number;
  private readonly kept = new Map<number, HTMLCanvasElement>();
  private spare: HTMLCanvasElement[] = [];

  /** `step` is how far apart the pictures asked for are, in seconds. */
  constructor(inner: PictureReader, step: number) {
    this.inner = inner;
    this.step = step;
  }

  async at(seconds: number): Promise<CanvasImageSource | null> {
    const key = (time: number) => Math.round(time * 10_000);
    const found = this.kept.get(key(seconds));
    if (found) return found;
    this.spare.push(...this.kept.values());
    this.kept.clear();
    for (let i = CHUNK - 1; i >= 0; i -= 1) {
      const time = seconds - i * this.step;
      if (time < 0) continue;
      const picture = await this.inner.at(time);
      if (!picture) continue;
      const { width, height } = picture instanceof HTMLVideoElement ? { width: picture.videoWidth, height: picture.videoHeight } : (picture as HTMLCanvasElement);
      const copy = this.spare.pop() ?? document.createElement('canvas');
      copy.width = width;
      copy.height = height;
      copy.getContext('2d', { alpha: false })?.drawImage(picture, 0, 0);
      this.kept.set(key(time), copy);
    }
    return this.kept.get(key(seconds)) ?? null;
  }

  close(): void {
    this.kept.clear();
    this.spare = [];
    this.inner.close();
  }
}
