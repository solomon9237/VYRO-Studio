import type { Line } from '../../core/captions.ts';
import { projectDuration } from '../../core/operations.ts';
import { isTimed } from '../../core/source.ts';
import { SPEECH_RATE, speechSpans, toSpeechRate, wordsToLines } from '../../core/speech.ts';
import type { Span, Word } from '../../core/speech.ts';
import { toSeconds } from '../../core/time.ts';
import type { Project } from '../../types/project.ts';
import { SAMPLE_RATE } from '../export/aac/encoder.ts';
import { MediaFiles } from '../export/mediaFiles.ts';
import type { OpenFiles } from '../export/mediaFiles.ts';
import { SoundMixer } from '../export/sound.ts';
import { MODELS } from './models.ts';
import type { FromWorker, SpeechModel, ToWorker } from './models.ts';

/** Music under a voice makes it harder to follow, so it can be left out. */
export type Voices = 'video' | 'audio' | 'all';

export interface SpeechProgress {
  /** Reading the sound, then downloading the model, then writing. */
  stage: 'sound' | 'model' | 'words';
  done: number;
  total: number;
}

/** The project with only the clips to listen to, at full volume so that quiet ones are heard. */
export function onlyVoices(project: Project, voices: Voices): Project {
  return {
    ...project,
    clips: project.clips.filter((clip) => isTimed(clip) && (voices === 'all' || clip.kind === voices)).map((clip) => (isTimed(clip) && clip.volume > 0 ? { ...clip, volume: 1 } : clip)),
  };
}

const BLOCK = 48_000;

async function readSpeech(project: Project, files: OpenFiles, report: (progress: SpeechProgress) => void, signal: AbortSignal): Promise<Float32Array> {
  const media = new MediaFiles(files);
  const mixer = new SoundMixer(project, (id) => media.sound(id));
  const seconds = Math.ceil(toSeconds(projectDuration(project)));
  const speech = new Float32Array(seconds * SPEECH_RATE);
  for (let second = 0; second < seconds; second += 1) {
    signal.throwIfAborted();
    const [left, right] = await mixer.read(second * SAMPLE_RATE, BLOCK);
    speech.set(toSpeechRate(left, right), second * SPEECH_RATE);
    if (second % 5 === 0) report({ stage: 'sound', done: second, total: seconds });
  }
  return speech;
}

function explain(reason: string): Error {
  console.error('Speech model failed:', reason);
  if (/fetch|network|load failed|Failed to|ERR_|40\d|50\d/i.test(reason)) return new Error('The speech model could not be downloaded. Check your connection and try again.');
  if (/memory|alloc|OOM|bad_alloc/i.test(reason)) return new Error('This device ran out of memory. Close other tabs, or choose Faster and try again.');
  return new Error('The speech model could not run in this browser. Try the latest Chrome or Safari.');
}

/** Keeps one worker for one job. Ending it is the only sure way to give its memory back. */
class Listener {
  private readonly worker: Worker;
  private settle: { resolve: (message: FromWorker) => void; reject: (error: unknown) => void } | null = null;

  constructor(onLoading: (loaded: number, total: number) => void, signal: AbortSignal) {
    this.worker = new Worker(new URL('./captionWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'loading') onLoading(data.loaded, data.total);
      else if (data.type === 'failed') this.settle?.reject(explain(data.reason));
      else this.settle?.resolve(data);
    };
    this.worker.onerror = (event) => this.settle?.reject(explain(event.message ?? 'Failed to load'));
    signal.addEventListener('abort', () => {
      this.worker.terminate();
      this.settle?.reject(signal.reason);
    }, { once: true });
  }

  ask(message: ToWorker): Promise<FromWorker> {
    return new Promise((resolve, reject) => {
      this.settle = { resolve, reject };
      this.worker.postMessage(message, message.type === 'listen' ? [message.samples.buffer as ArrayBuffer] : []);
    });
  }

  close(): void {
    this.worker.terminate();
  }
}

/** Writes captions from what is said in the project. Everything happens on this device. */
export async function transcribe(
  project: Project, files: OpenFiles, options: { model: SpeechModel; language: string; voices: Voices },
  report: (progress: SpeechProgress) => void, signal: AbortSignal,
): Promise<Line[]> {
  const speech = await readSpeech(onlyVoices(project, options.voices), files, report, signal);
  const spans = speechSpans(speech);
  if (spans.length === 0) return [];

  report({ stage: 'model', done: 0, total: 0 });
  const listener = new Listener((done, total) => report({ stage: 'model', done, total }), signal);
  try {
    await listener.ask({ type: 'load', repo: MODELS[options.model].repo });
    const lines: Line[] = [];
    const total = spans.reduce((sum, span) => sum + span.to - span.from, 0);
    let done = 0;
    for (const [id, span] of spans.entries()) {
      report({ stage: 'words', done, total });
      const heard = await listener.ask({ type: 'listen', id, samples: cut(speech, span), language: options.language });
      if (heard.type === 'heard') lines.push(...wordsToLines(heard.words satisfies Word[], span));
      done += span.to - span.from;
    }
    return lines;
  } finally {
    listener.close();
  }
}

const cut = (speech: Float32Array, { from, to }: Span): Float32Array => speech.slice(Math.round(from * SPEECH_RATE), Math.round(to * SPEECH_RATE));
