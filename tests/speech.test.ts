import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ops from '../src/core/operations.ts';
import { createProject } from '../src/core/project.ts';
import { SPEECH_RATE, speechSpans, toSpeechRate, wordsToLines } from '../src/core/speech.ts';
import { TICKS_PER_SECOND } from '../src/core/time.ts';
import { onlyVoices } from '../src/engine/speech/transcribe.ts';

/** Faint hiss, with a voice-like buzz in the given seconds. */
function sound(length: number, ...voiced: [number, number][]) {
  return Float32Array.from({ length: length * SPEECH_RATE }, (_, i) => {
    const at = i / SPEECH_RATE;
    const loud = voiced.some(([from, to]) => at >= from && at < to);
    return Math.sin(i * 1.7) * 0.0008 + (loud ? Math.sin(i * 0.09) * 0.2 : 0);
  });
}
const near = (actual: number, wanted: number) => assert.ok(Math.abs(actual - wanted) < 0.25, `${actual} is not near ${wanted}`);

test('speech is found, and long silences are left out', () => {
  const spans = speechSpans(sound(40, [2, 6], [6.8, 9], [25, 30]));
  assert.equal(spans.length, 2);
  near(spans[0]!.from, 1.9); near(spans[0]!.to, 9.1);
  near(spans[1]!.from, 24.9); near(spans[1]!.to, 30.1);
  assert.deepEqual(speechSpans(sound(10)), []);
  assert.deepEqual(speechSpans(new Float32Array(0)), []);
});

test('nonstop speech is cut into stretches the model can hear', () => {
  const spans = speechSpans(sound(80, [0, 80]));
  assert.ok(spans.every(({ from, to }) => to - from <= 28.5), JSON.stringify(spans));
  near(spans[0]!.from, 0); near(spans.at(-1)!.to, 80);
  for (let i = 1; i < spans.length; i += 1) near(spans[i]!.from, spans[i - 1]!.to);
});

test('sound keeps its pitch and level when brought down to the speech rate', () => {
  const tone = Float32Array.from({ length: 48_000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48_000) * 0.5);
  const low = toSpeechRate(tone, tone);
  assert.equal(low.length, SPEECH_RATE);
  const crossings = low.reduce((sum, value, i) => sum + Number(i > 0 && low[i - 1]! < 0 && value >= 0), 0);
  assert.ok(Math.abs(crossings - 440) <= 1);
  assert.ok(Math.max(...low) > 0.47);
});

const said = (text: string, step = 0.4) => text.split(' ').map((word, i) => ({ text: ` ${word}`, from: i * step, to: (i + 1) * step }));

test('words become short captions that end with their sentences', () => {
  const lines = wordsToLines(said('Welcome to my channel. Today I am going to show you how to cook'), { from: 10, to: 16 });
  assert.deepEqual(lines.map(({ text }) => text), ['Welcome to my channel.', 'Today I am going to show', 'you how to cook']);
  assert.equal(lines[0]!.start, 10 * TICKS_PER_SECOND);
  assert.equal(lines[1]!.start, Math.round(11.6 * TICKS_PER_SECOND));
  for (let i = 1; i < lines.length; i += 1) assert.ok(lines[i]!.start >= lines[i - 1]!.start + lines[i - 1]!.duration);
});

test('a breath starts a new caption, and sounds that are not words are dropped', () => {
  const lines = wordsToLines([{ text: '[Music]', from: 0, to: 1 }, { text: ' Hello', from: 1, to: 1.4 }, { text: ' there', from: 3, to: 3.4 }], { from: 0, to: 5 });
  assert.deepEqual(lines.map(({ text }) => text), ['Hello', 'there']);
});

test('useless word times are replaced by an even share', () => {
  const lines = wordsToLines('one two three four five six seven eight'.split(' ').map((text) => ({ text, from: 0, to: 0 })), { from: 0, to: 8 });
  assert.equal(lines[0]!.start, 0);
  assert.ok(lines.length > 1 && lines.at(-1)!.start > 3 * TICKS_PER_SECOND);
  assert.ok(lines.at(-1)!.start + lines.at(-1)!.duration <= 9 * TICKS_PER_SECOND);
});

test('new captions replace the old and keep their look', () => {
  const style = { text: '', fontSize: 62, bold: true, y: 0.3 };
  const line = (start: number, text: string) => ({ start: start * TICKS_PER_SECOND, duration: TICKS_PER_SECOND, text });
  const first = ops.styleCaptions(ops.addCaptions(createProject(), [line(0, 'a'), line(1, 'b')], style), { color: '#ff0000' });
  const next = ops.replaceCaptions(first, [line(0, 'new')], style);
  assert.deepEqual(ops.captionsOf(next).map(({ text, color }) => [text, color]), [['new', '#ff0000']]);
  assert.equal(next.tracks.length, first.tracks.length);
});

test('only the chosen voices are listened to', () => {
  const asset = (id: string, kind: 'video' | 'audio') => ({ id, kind, name: id, size: 1, duration: 5 * TICKS_PER_SECOND, width: 10, height: 10 });
  let project = [asset('v', 'video'), asset('a', 'audio')].reduce(ops.addAsset, createProject());
  project = ops.addMediaClip(ops.addMediaClip(project, 0, 'v')!.project, 0, 'a')!.project;
  assert.deepEqual(onlyVoices(project, 'video').clips.map(({ kind }) => kind), ['video']);
  assert.equal(onlyVoices(project, 'all').clips.length, 2);
});
