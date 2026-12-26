export const PEAKS_PER_SECOND = 50;

/** Decoding needs the whole file in memory, so very large ones go without a waveform. */
const MAX_BYTES = 200_000_000;
/** Plenty for drawing, and a fifth of the memory of full quality. */
const SAMPLE_RATE = 8000;

/** Loudest point in each slice, from 0 to 255. Null when the file is too large. */
export async function measurePeaks(file: Blob): Promise<Uint8Array | null> {
  if (file.size > MAX_BYTES) return null;
  const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const sound = await decoder.decodeAudioData(await file.arrayBuffer());
  const slice = sound.sampleRate / PEAKS_PER_SECOND;
  const peaks = new Uint8Array(Math.ceil(sound.length / slice));
  for (let channel = 0; channel < sound.numberOfChannels; channel += 1) {
    const samples = sound.getChannelData(channel);
    for (let i = 0; i < peaks.length; i += 1) {
      let loudest = 0;
      const end = Math.min(samples.length, Math.floor((i + 1) * slice));
      for (let s = Math.floor(i * slice); s < end; s += 1) loudest = Math.max(loudest, Math.abs(samples[s] ?? 0));
      peaks[i] = Math.max(peaks[i] ?? 0, Math.min(255, Math.round(loudest * 255)));
    }
    // Lets the interface respond between channels.
    await new Promise((resolve) => setTimeout(resolve));
  }
  return peaks;
}
