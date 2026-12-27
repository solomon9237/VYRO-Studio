export type SpeechModel = 'base' | 'tiny';

/** Kept by onnx-community on Hugging Face. The `timestamped` versions can say when each word was spoken. */
export const MODELS: Record<SpeechModel, { repo: string; label: string; megabytes: number }> = {
  base: { repo: 'onnx-community/whisper-base_timestamped', label: 'More accurate', megabytes: 85 },
  tiny: { repo: 'onnx-community/whisper-tiny_timestamped', label: 'Faster', megabytes: 45 },
};

export const LANGUAGES: [code: string, name: string][] = [
  ['en', 'English'], ['yo', 'Yoruba'], ['ha', 'Hausa'], ['fr', 'French'], ['ar', 'Arabic'], ['pt', 'Portuguese'], ['es', 'Spanish'],
  ['sw', 'Swahili'], ['de', 'German'], ['it', 'Italian'], ['nl', 'Dutch'], ['tr', 'Turkish'], ['ru', 'Russian'], ['hi', 'Hindi'],
  ['ur', 'Urdu'], ['id', 'Indonesian'], ['zh', 'Chinese'], ['ja', 'Japanese'], ['ko', 'Korean'],
];
/** Languages these small models have heard too little of to be relied on. */
export const WEAK_LANGUAGES = new Set(['yo', 'ha', 'sw', 'ur']);

/** Messages between the page and captionWorker.ts. */
export type ToWorker =
  | { type: 'load'; repo: string }
  | { type: 'listen'; id: number; samples: Float32Array; language: string };

export type FromWorker =
  | { type: 'loading'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'heard'; id: number; words: { text: string; from: number; to: number | null }[] }
  | { type: 'failed'; reason: string };

/** Whether this model was downloaded before. The library keeps it in the browser's own cache. */
export async function isSaved(model: SpeechModel): Promise<boolean> {
  try {
    const saved = await (await caches.open('transformers-cache')).keys();
    return saved.some(({ url }) => url.includes(MODELS[model].repo) && url.endsWith('.onnx'));
  } catch {
    return false;
  }
}
