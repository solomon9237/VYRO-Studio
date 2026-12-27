import { env, pipeline } from '@huggingface/transformers';
import type { FromWorker, ToWorker } from './models.ts';

/** Runs the speech model away from the page, which would otherwise freeze for seconds at a time. */
type Recognizer = (samples: Float32Array, options: object) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

const scope = self as unknown as { postMessage: (message: FromWorker) => void; onmessage: ((event: MessageEvent<ToWorker>) => void) | null };
env.allowLocalModels = false;

let recognizer: Recognizer | null = null;
const files = new Map<string, { loaded: number; total: number }>();

function report(info: unknown): void {
  const { status, file, loaded, total } = info as { status?: string; file?: string; loaded?: number; total?: number };
  if (status !== 'progress' || !file || !total) return;
  files.set(file, { loaded: loaded ?? 0, total });
  const all = [...files.values()];
  scope.postMessage({ type: 'loading', loaded: all.reduce((sum, one) => sum + one.loaded, 0), total: all.reduce((sum, one) => sum + one.total, 0) });
}

async function handle(message: ToWorker): Promise<void> {
  if (message.type === 'load') {
    // WebAssembly rather than WebGPU: word times leak graphics memory in this library, which phones have little of.
    recognizer = (await pipeline('automatic-speech-recognition', message.repo, { device: 'wasm', dtype: 'q8', progress_callback: report })) as unknown as Recognizer;
    scope.postMessage({ type: 'ready' });
    return;
  }
  const { id, samples, language } = message;
  if (!recognizer) throw new Error('The speech model is not ready.');
  const { text, chunks = [] } = await recognizer(samples, { return_timestamps: 'word', language, task: 'transcribe', no_repeat_ngram_size: 8 });
  // Without word times the text is still worth having. The page shares the time out.
  const words = chunks.length > 0
    ? chunks.map(({ text: word, timestamp: [from, to] }) => ({ text: word, from, to }))
    : text.trim().split(/\s+/).filter(Boolean).map((word) => ({ text: word, from: 0, to: 0 }));
  scope.postMessage({ type: 'heard', id, words });
}

scope.onmessage = ({ data }) => {
  handle(data).catch((error: unknown) => scope.postMessage({ type: 'failed', reason: error instanceof Error ? error.message : String(error) }));
};
