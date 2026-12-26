import { findAsset, projectDuration } from '../../core/operations.ts';
import { isPicture, isReversed, sourceMoment } from '../../core/source.ts';
import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { spanOf } from '../../core/transitions.ts';
import type { Clip, FrameRate, Project, VideoClip } from '../../types/project.ts';
import { drawFrame, loadFonts } from '../compositor.ts';
import { shrink } from '../media/mediaEngine.ts';
import { AacEncoder, SAMPLE_RATE } from './aac/encoder.ts';
import { BLOCK } from './aac/mdct.ts';
import { readMp4 } from './mp4Reader.ts';
import type { Mp4Track } from './mp4Reader.ts';
import { Mp4Writer } from './mp4Writer.ts';
import { BackwardPictures, DecodedPictures, SoughtPictures } from './pictures.ts';
import type { PictureReader } from './pictures.ts';
import { audibleClips, openSound, SoundMixer } from './sound.ts';

export interface ExportSettings {
  /** Length of the shorter side: 720 or 1080. */
  resolution: 720 | 1080;
  fps: FrameRate;
  /** Bits per second of sound. */
  soundQuality: 128_000 | 192_000 | 256_000;
}

export interface ExportProgress {
  /** Pictures finished, out of the total. */
  done: number;
  total: number;
  /** Null until there is enough to judge by. */
  secondsLeft: number | null;
}

const LONGEST_SIDE = 3840;

/** The size of the finished video. Encoders need even numbers. */
export function exportSize({ canvas }: Project, resolution: number): { width: number; height: number; scale: number } {
  const scale = Math.min(resolution / Math.min(canvas.width, canvas.height), LONGEST_SIDE / Math.max(canvas.width, canvas.height));
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(canvas.width), height: even(canvas.height), scale };
}

/** Bits per second of picture. Faster video needs more, but not in proportion. */
export const videoBitrate = (width: number, height: number, fps: number): number =>
  Math.round(width * height * 0.12 * 30 * Math.max(0.85, (fps / 30) ** 0.6));

export function estimateBytes(project: Project, settings: ExportSettings): number {
  const { width, height } = exportSize(project, settings.resolution);
  const sound = audibleClips(project).length > 0 ? settings.soundQuality : 0;
  return ((videoBitrate(width, height, settings.fps) + sound) * toSeconds(projectDuration(project))) / 8;
}

/** H.264 levels: name, largest picture and most work per second, in 16-pixel blocks. */
const LEVELS: [level: number, blocks: number, rate: number][] = [
  [0x1f, 3600, 108_000], [0x20, 5120, 216_000], [0x28, 8192, 245_760], [0x2a, 8704, 522_240], [0x32, 22_080, 589_824], [0x33, 36_864, 983_040], [0x34, 36_864, 2_073_600],
];

async function chooseEncoder(width: number, height: number, fps: number): Promise<VideoEncoderConfig> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error('This browser cannot make videos. Use an up-to-date Chrome, Edge or Safari.');
  }
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const usable = LEVELS.filter(([, most, rate]) => blocks <= most && blocks * fps <= rate).map(([level]) => level.toString(16));
  // High profile looks best for its size. The others are there for older devices.
  for (const profile of ['6400', '4d00', '4200', '42e0']) {
    for (const level of usable.slice(0, 2)) {
      const config: VideoEncoderConfig = {
        codec: `avc1.${profile}${level}`, width, height, framerate: fps, bitrate: videoBitrate(width, height, fps), avc: { format: 'avc' }, latencyMode: 'quality',
      };
      const answer = await VideoEncoder.isConfigSupported(config).catch(() => null);
      if (answer?.supported) return config;
    }
  }
  throw new Error('This device cannot make an MP4 at this size. Try 720p or 30 FPS, or another browser.');
}

export type OpenFiles = Record<string, { url: string } | undefined>;

/** Opens each file once, and keeps readers only while their clips are on screen. */
class Pictures {
  private readonly readers = new Map<string, Promise<PictureReader>>();
  private readonly images = new Map<string, Promise<CanvasImageSource>>();
  private readonly current = new Map<string, CanvasImageSource>();
  private readonly project: Project;
  private readonly fps: number;
  private readonly media: Media;

  constructor(project: Project, fps: number, media: Media) {
    this.project = project;
    this.fps = fps;
    this.media = media;
  }

  readonly source = (clip: Clip): CanvasImageSource | null => this.current.get(clip.id) ?? null;

  private async openReader(clip: VideoClip): Promise<PictureReader> {
    const { file, tracks, url } = await this.media.open(clip.mediaId);
    const track = tracks.find(({ kind }) => kind === 'video');
    const reader = (track && (await DecodedPictures.open(file, track, LONGEST_SIDE))) ?? new SoughtPictures(url);
    return isReversed(clip) ? new BackwardPictures(reader, clip.speed / this.fps) : reader;
  }

  private async read(clip: VideoClip, seconds: number): Promise<CanvasImageSource | null> {
    let reader = this.readers.get(clip.id);
    if (!reader) {
      reader = this.openReader(clip);
      this.readers.set(clip.id, reader);
    }
    try {
      return await (await reader).at(seconds);
    } catch (error) {
      // Some files are slightly broken. The browser's player forgives more than its decoder.
      console.error('Decoding failed, using the player instead', error);
      (await reader).close();
      const { url } = await this.media.open(clip.mediaId);
      const player = new SoughtPictures(url);
      this.readers.set(clip.id, Promise.resolve(player));
      return player.at(seconds);
    }
  }

  /** Gets ready every picture that drawFrame will ask for at this moment. */
  async prepare(tick: number): Promise<void> {
    const frame = TICKS_PER_SECOND / this.fps;
    const hidden = new Set(this.project.tracks.filter((track) => track.hidden).map((track) => track.id));
    await Promise.all(
      this.project.clips.filter(isPicture).map(async (clip) => {
        const { from, to } = spanOf(this.project, clip);
        if (tick < from || tick >= to || hidden.has(clip.trackId)) {
          if (tick >= to) this.release(clip.id);
          return;
        }
        let picture: CanvasImageSource | null;
        if (clip.kind === 'image') {
          let image = this.images.get(clip.mediaId);
          if (!image) {
            image = this.media.open(clip.mediaId).then(({ url }) => loadImage(url));
            this.images.set(clip.mediaId, image);
          }
          picture = await image;
        } else {
          const length = findAsset(this.project, clip.mediaId)?.duration ?? 0;
          picture = await this.read(clip, toSeconds(sourceMoment(clip, tick, frame, length).at));
        }
        if (picture) this.current.set(clip.id, picture);
      }),
    );
  }

  private release(id: string): void {
    this.current.delete(id);
    const reader = this.readers.get(id);
    if (!reader) return;
    this.readers.delete(id);
    void reader.then((opened) => opened.close()).catch(() => undefined);
  }

  close(): void {
    for (const id of [...this.readers.keys()]) this.release(id);
  }
}

async function loadImage(url: string): Promise<CanvasImageSource> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return shrink(image);
}

class Media {
  private readonly opened = new Map<string, Promise<{ file: Blob; tracks: Mp4Track[]; url: string }>>();
  private readonly sounds = new Map<string, ReturnType<typeof openSound>>();
  private readonly files: OpenFiles;

  constructor(files: OpenFiles) {
    this.files = files;
  }

  open(id: string) {
    let found = this.opened.get(id);
    if (!found) {
      const url = this.files[id]?.url;
      if (!url) return Promise.reject(new Error('A file used in this video is missing. Choose it again in the media library.'));
      found = fetch(url).then((response) => response.blob()).then(async (file) => ({ file, url, tracks: await readMp4(file).catch(() => []) }));
      this.opened.set(id, found);
    }
    return found;
  }

  sound(id: string) {
    let found = this.sounds.get(id);
    if (!found) {
      found = this.open(id).then(({ file, tracks }) => openSound(file, tracks));
      this.sounds.set(id, found);
    }
    return found;
  }
}

/** Lets the page respond to taps. Encoding would otherwise freeze it. */
const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));
const KEYFRAME_SECONDS = 2;
const MAX_QUEUE = 4;
const REPORT_MS = 150;

/** Makes the finished MP4. Every picture is drawn by the same code as the preview. */
export async function exportVideo(project: Project, files: OpenFiles, settings: ExportSettings, onProgress: (progress: ExportProgress) => void, signal: AbortSignal): Promise<Blob> {
  const { fps } = settings;
  const { width, height, scale } = exportSize(project, settings.resolution);
  const ticks = projectDuration(project);
  if (ticks === 0) throw new Error('Add something to the timeline first.');
  const step = TICKS_PER_SECOND / fps;
  const total = Math.max(1, Math.ceil(ticks / step));

  const config = await chooseEncoder(width, height, fps);
  await loadFonts(project);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('This browser could not create a drawing surface.');

  const writer = new Mp4Writer({ width, height, fps });
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const details = metadata?.decoderConfig;
      if (details?.description) {
        const source = details.description;
        const data = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
        writer.setVideoConfig(data.slice(), details.colorSpace);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      writer.addPicture(data, chunk.timestamp / 1e6, chunk.type === 'key');
    },
    error: (error) => { failure = error; },
  });
  const media = new Media(files);
  const pictures = new Pictures(project, fps, media);
  const mixer = audibleClips(project).length > 0 ? new SoundMixer(project, (id) => media.sound(id)) : null;
  const sound = new AacEncoder(settings.soundQuality);
  const samples = Math.ceil((ticks * SAMPLE_RATE) / TICKS_PER_SECOND);
  let soundDone = 0;

  /** Keeps sound a little ahead of the picture, so the two are stored side by side. */
  const encodeSoundUntil = async (end: number): Promise<void> => {
    while (mixer && soundDone < end) {
      // Exactly as much as will be used. The mixer only moves forwards, so nothing can be read twice.
      const blocks = Math.min(12, Math.ceil((end - soundDone) / BLOCK));
      const [left, right] = await mixer.read(soundDone, BLOCK * blocks);
      for (let i = 0; i < blocks; i += 1, soundDone += BLOCK) {
        writer.addSound(sound.encode(left.subarray(i * BLOCK, (i + 1) * BLOCK), right.subarray(i * BLOCK, (i + 1) * BLOCK)));
      }
      signal.throwIfAborted();
      await breathe();
    }
  };

  const startedAt = performance.now();
  let reportedAt = -Infinity;
  let restedAt = startedAt;
  try {
    encoder.configure(config);
    for (let i = 0; i < total; i += 1) {
      signal.throwIfAborted();
      if (failure) throw failure;
      const tick = i * step;
      await encodeSoundUntil(Math.min(samples, Math.ceil(((i + fps) / fps) * SAMPLE_RATE)));
      await pictures.prepare(tick);
      drawFrame(ctx, project, tick, pictures.source, scale);
      const picture = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(picture, { keyFrame: i % (fps * KEYFRAME_SECONDS) === 0 });
      picture.close();
      while (encoder.encodeQueueSize > MAX_QUEUE && !failure) await breathe();

      const now = performance.now();
      if (now - restedAt > 30) {
        await breathe();
        restedAt = performance.now();
      }
      if (now - reportedAt > REPORT_MS) {
        const elapsed = (now - startedAt) / 1000;
        const done = i + 1;
        onProgress({ done, total, secondsLeft: elapsed > 2 ? (elapsed / done) * (total - done) : null });
        reportedAt = now;
      }
    }
    await encoder.flush();
    if (failure) throw failure;
    // One extra block, because each block finishes the one before it.
    await encodeSoundUntil(samples + BLOCK);
    signal.throwIfAborted();
    onProgress({ done: total, total, secondsLeft: 0 });
    return writer.finish(total * step);
  } finally {
    pictures.close();
    if (encoder.state !== 'closed') encoder.close();
  }
}
