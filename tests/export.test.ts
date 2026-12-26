import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProject } from '../src/core/project.ts';
import { AacEncoder, AUDIO_CONFIG } from '../src/engine/export/aac/encoder.ts';
import { spectrumOf } from '../src/engine/export/aac/mdct.ts';
import { SCALE_TABLE, SPECTRUM_TABLES } from '../src/engine/export/aac/tables.ts';
import { SoundMixer } from '../src/engine/export/sound.ts';
import * as ops from '../src/core/operations.ts';
import { exportSize } from '../src/engine/export/exporter.ts';
import { readMp4 } from '../src/engine/export/mp4Reader.ts';
import { Mp4Writer } from '../src/engine/export/mp4Writer.ts';

const bytes = (length: number, value: number) => new Uint8Array(length).fill(value);

test('a written MP4 reads back with the same samples and times', async () => {
  const writer = new Mp4Writer({ width: 1080, height: 1920, fps: 30 });
  writer.setVideoConfig(Uint8Array.of(1, 0x64, 0, 0x28, 255));
  // Shown out of order, as encoders that look ahead send them.
  const shown = [0, 2, 1, 3, 5, 4];
  shown.forEach((frame, i) => {
    writer.addPicture(bytes(100 + i, i + 1), frame / 30, i === 0 || i === 3);
    if (i % 2 === 0) writer.addSound(bytes(20 + i, 0xa0 + i));
  });
  const file = writer.finish(120);
  const [video, audio] = await readMp4(file);
  assert.ok(video && audio);
  assert.deepEqual([video.codec, video.width, video.height, video.rotation], ['avc1.640028', 1080, 1920, 0]);
  assert.deepEqual([...video.times].map((time) => Math.round(time * 30)), shown);
  assert.deepEqual([...video.isKey], [1, 0, 0, 1, 0, 0]);
  assert.deepEqual([audio.sampleRate, audio.channels, [...audio.config!]], [48000, 2, [...AUDIO_CONFIG]]);
  assert.equal(audio.times[1], 0); // the first block is the encoder's own silence
  const data = new Uint8Array(await file.arrayBuffer());
  video.offsets.forEach((offset, i) => assert.deepEqual([data[offset], data[offset + video.sizes[i]! - 1], video.sizes[i]], [i + 1, i + 1, 100 + i]));
  audio.offsets.forEach((offset, i) => assert.deepEqual([data[offset], audio.sizes[i]], [0xa0 + i * 2, 20 + i * 2]));
});

test('files that are not MP4 give no tracks', async () => {
  assert.deepEqual(await readMp4(new Blob([bytes(500, 7)])), []);
  assert.deepEqual(await readMp4(new Blob([])), []);
});

test('the fast transform matches its definition', () => {
  const wave = (n: number) => Math.sin(n * 0.31) * 0.5 + Math.cos(n * 1.7) * 0.2;
  const before = Float32Array.from({ length: 1024 }, (_, n) => wave(n));
  const after = Float32Array.from({ length: 1024 }, (_, n) => wave(n + 1024));
  const out = new Float64Array(1024);
  spectrumOf(before, after, out);
  for (const k of [0, 1, 100, 777, 1023]) {
    let sum = 0;
    for (let n = 0; n < 2048; n += 1) {
      const sample = n < 1024 ? before[n]! : after[n - 1024]!;
      sum += 2 * sample * Math.sin((Math.PI * (n + 0.5)) / 2048) * Math.cos(((2 * Math.PI) / 2048) * (n + 512.5) * (k + 0.5));
    }
    assert.ok(Math.abs(sum - out[k]!) < 1e-9);
  }
});

test('every code table is complete, so no sound can be written wrongly', () => {
  for (const { lengths } of [SCALE_TABLE, ...SPECTRUM_TABLES]) {
    assert.equal(lengths.reduce((sum, length) => sum + 2 ** -length, 0), 1);
  }
});

test('sound blocks stay within their budget, and silence is tiny', () => {
  const encoder = new AacEncoder(128_000);
  const loud = Float32Array.from({ length: 1024 }, (_, n) => ((n * 7919) % 101) / 50 - 1);
  const limit = (128_000 * 1024) / 48_000 / 8;
  for (let i = 0; i < 5; i += 1) assert.ok(encoder.encode(loud, loud.toReversed()).length <= limit);
  const quiet = new AacEncoder(192_000);
  assert.ok(quiet.encode(new Float32Array(1024), new Float32Array(1024)).length < 30);
});

test('export sizes follow the format and are even', () => {
  const project = createProject();
  assert.deepEqual(exportSize(project, 720), { width: 720, height: 1280, scale: 720 / 1080 });
  const odd = exportSize({ ...project, canvas: { ...project.canvas, width: 1000, height: 1234 } }, 720);
  assert.deepEqual([odd.width % 2, odd.height % 2], [0, 0]);
  assert.equal(exportSize({ ...project, canvas: { ...project.canvas, width: 240, height: 3840 } }, 1080).height, 3840);
});

test('changing speed keeps pitch, level and timing', async () => {
  const media = { id: 'a', kind: 'audio' as const, name: 'a', size: 1, duration: 3600, width: 0, height: 0 };
  const added = ops.addMediaClip(ops.addAsset(createProject(), media), 0, 'a')!;
  const tone = async (from: number, count: number): Promise<[Float32Array, Float32Array]> => {
    // A 440 Hz tone that doubles in level half way through the file.
    const side = Float32Array.from({ length: count }, (_, i) => {
      const time = (from + i) / 44_100;
      return time < 0 ? 0 : (time < 3 ? 0.2 : 0.4) * Math.sin(2 * Math.PI * 440 * time);
    });
    return [side, side.slice()];
  };
  for (const speed of [0.5, 1, 1.5, 2]) {
    const mixer = new SoundMixer(ops.setSpeed(added.project, added.clipId, speed), async () => ({ rate: 44_100, read: tone }));
    const samples: number[] = [];
    // Uneven steps, as the exporter takes them.
    for (const count of [1024, 7168, 12_288, 3072, 24_576, 48_000]) samples.push(...(await mixer.read(samples.length, count))[0]);
    const second = samples.slice(24_000, 72_000);
    const crossings = second.filter((value, i) => value <= 0 && (second[i + 1] ?? 0) > 0).length;
    assert.ok(Math.abs(crossings - 440) <= 2, `${speed}: ${crossings} Hz`);
    const level = (at: number) => Math.max(...samples.slice(at * 48_000, at * 48_000 + 500).map(Math.abs));
    assert.ok(Math.abs(level(3 / speed - 0.2 > 1.9 ? 1.5 : 3 / speed - 0.2) - 0.2) < 0.01);
  }
});
