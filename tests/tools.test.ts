import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addShots, cleared, fitMusic } from '../src/core/assemble.ts';
import { beatCuts, bestParts } from '../src/core/moments.ts';
import * as ops from '../src/core/operations.ts';
import { backgroundColor, suggestColor } from '../src/core/pictureAdvice.ts';
import { createProject, parseProject } from '../src/core/project.ts';
import { TICKS_PER_SECOND } from '../src/core/time.ts';
import { fillTemplate, TEMPLATES } from '../src/engine/templates.ts';

const S = TICKS_PER_SECOND;
const project = () => [
  { id: 'v', kind: 'video' as const, name: 'v.mp4', size: 1, duration: 10 * S, width: 1920, height: 1080 },
  { id: 'p', kind: 'image' as const, name: 'p.jpg', size: 1, duration: 0, width: 800, height: 1000 },
  { id: 'a', kind: 'audio' as const, name: 'a.mp3', size: 1, duration: 60 * S, width: 0, height: 0 },
].reduce(ops.addAsset, createProject());

/** A flat picture of one colour, with a square of another in the middle. */
function pixels(edge: [number, number, number], middle = edge, size = 40) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const inside = x > 10 && x < 30 && y > 10;
    data.set([...(inside ? middle : edge), 255], (y * size + x) * 4);
  }
  return { data, width: size, height: size };
}

test('cuts land on beats, and are even without music', () => {
  const peaks = new Uint8Array(50 * 20).fill(20);
  for (let beat = 0; beat < 20; beat += 2) peaks.fill(200, beat * 50 + 5, beat * 50 + 15);
  assert.deepEqual(beatCuts(peaks, 50, 4), [2.1, 4.1, 6.1, 8.1]);
  assert.deepEqual(beatCuts(null, 50, 2, 1, 3), [2, 4]);
});

test('the loudest parts are kept in order and joined when they touch', () => {
  const peaks = new Uint8Array(50 * 60).fill(10);
  peaks.fill(200, 50 * 40, 50 * 50);
  peaks.fill(150, 50 * 10, 50 * 15);
  assert.deepEqual(bestParts(peaks, 50, 60, 15), [{ from: 10, length: 5 }, { from: 40, length: 10 }]);
  assert.deepEqual(bestParts(null, 50, 12, 15), [{ from: 0, length: 12 }]);
  assert.equal(bestParts(null, 50, 100, 30).reduce((sum, part) => sum + part.length, 0), 30);
});

test('shots follow each other, stay inside their files, and end the music', () => {
  const withMusic = ops.addMediaClip(project(), 0, 'a')!.project;
  const made = fitMusic(addShots(cleared(withMusic, true), [{ assetId: 'v', from: 9, length: 3 }, { assetId: 'p', length: 2, transition: 'dissolve', push: 0.1 }]));
  const [music, video, photo] = made.clips;
  assert.deepEqual([video!.start, video!.duration, video!.kind === 'video' && video!.sourceStart], [0, 3 * S, 7 * S]);
  assert.deepEqual([photo!.start, photo!.duration, photo!.kind === 'image' && photo!.transition?.kind], [3 * S, 2 * S, 'dissolve']);
  assert.deepEqual([music!.duration, music!.kind === 'audio' && music!.fadeOut], [5 * S, S]);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(made))), made);
});

test('every template makes a sound project from one picture or many', () => {
  for (const template of TEMPLATES) for (const files of [['p'], ['v', 'p']]) {
    const made = fillTemplate(project(), template, files);
    assert.deepEqual(parseProject(JSON.parse(JSON.stringify(made))), made, template.id);
    assert.equal(made.clips.filter((clip) => clip.kind === 'text').length, template.words.length, template.id);
    assert.equal(made.clips.filter((clip) => clip.kind !== 'text').length, template.shots.length, template.id);
    assert.equal(ops.projectDuration(made), ops.mainEnd(made), `${template.id}: words outlast the pictures`);
  }
});

test('a dark, dull picture is lifted and a good one is left nearly alone', () => {
  const dull = suggestColor(pixels([40, 45, 50], [60, 66, 70]));
  assert.ok(dull.brightness > 20 && dull.contrast > 10 && dull.saturation > 5);
  const full = Array.from({ length: 256 }, (_, v) => [v, v, v * 0.6, 255]).flat();
  const good = suggestColor({ data: new Uint8ClampedArray(full), width: 256, height: 1 });
  assert.ok(Math.abs(good.brightness) < 15 && good.contrast < 10);
  assert.equal(suggestColor(pixels([90, 90, 90])).saturation, 0);
});

test('the background colour is read from the edges', () => {
  const { color, share } = backgroundColor(pixels([0, 200, 40], [200, 120, 90]));
  assert.equal(color, '#00c828');
  assert.ok(share > 0.7);
});

test('a project from before retouching still opens', () => {
  const current = ops.addMediaClip(project(), 0, 'p')!.project;
  const old = JSON.parse(JSON.stringify(current)) as { schemaVersion: number; clips: Record<string, any>[] };
  old.schemaVersion = 4;
  for (const clip of old.clips) { delete clip.cutout; delete clip.effects.smooth; }
  assert.deepEqual(parseProject(old), current);
});
