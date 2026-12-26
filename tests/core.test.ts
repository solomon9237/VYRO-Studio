import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ops from '../src/core/operations.ts';
import { createProject, parseProject, toCanvasSize } from '../src/core/project.ts';
import { formatTimecode, snapToFrame, TICKS_PER_SECOND, ticksPerFrame } from '../src/core/time.ts';
import { visibleClips } from '../src/engine/compositor.ts';
import { wrapText } from '../src/engine/textLayout.ts';
import { amend, record, redo, startHistory, undo } from '../src/store/history.ts';
import { containSize, coverScale } from '../src/engine/compositor.ts';
import { kindOf } from '../src/engine/media/probe.ts';
import type { FrameRate, MediaAsset, MediaKind } from '../src/types/project.ts';

const S = TICKS_PER_SECOND;
const style = { text: 'Title', fontSize: 120, bold: true, y: 0 };

test('every frame boundary is a whole tick', () => {
  for (const fps of [24, 25, 30, 60] as FrameRate[]) assert.ok(Number.isInteger(ticksPerFrame(fps)));
});

test('timecode counts frames, seconds, minutes and hours', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00');
  assert.equal(formatTimecode(61 * S + 29 * 20, 30), '01:01:29');
  assert.equal(formatTimecode(3600 * S, 60), '1:00:00:00');
  assert.equal(snapToFrame(29, 30), 20);
});

test('text at an occupied time goes on a new track', () => {
  const first = ops.addTextClip(createProject(), 0, style).project;
  const second = ops.addTextClip(first, S, style).project;
  assert.equal(second.tracks.length, first.tracks.length + 1);
  assert.notEqual(second.clips[0]?.trackId, second.clips[1]?.trackId);
  assert.deepEqual(second.tracks.map((t) => t.kind), ['text', 'text', 'overlay', 'video', 'audio']);
  // The newest track is in front, so its clip is drawn last.
  assert.equal(visibleClips(second, S).at(-1)?.id, second.clips[1]?.id);
});

test('clips stop at their neighbours instead of overlapping', () => {
  const a = ops.addTextClip(createProject(), 0, style);
  const b = ops.addTextClip(a.project, 5 * S, style);
  const longer = ops.setClipTiming(b.project, a.clipId, { duration: 60 * S });
  assert.equal(ops.findClip(longer, a.clipId)?.duration, 5 * S);
  const later = ops.setClipTiming(b.project, a.clipId, { start: 60 * S });
  assert.equal(ops.findClip(later, a.clipId)?.start, 2 * S);
  const earlier = ops.setClipTiming(b.project, b.clipId, { start: 0 });
  assert.equal(ops.findClip(earlier, b.clipId)?.start, 3 * S);
  assert.equal(ops.findClip(ops.setClipTiming(b.project, b.clipId, { duration: 0 }), b.clipId)?.duration, 20);
});

test('locked tracks refuse edits', () => {
  const { project, clipId } = ops.addTextClip(createProject(), 0, style);
  const trackId = ops.findClip(project, clipId)!.trackId;
  const locked = ops.updateTrack(project, trackId, { locked: true });
  assert.equal(ops.updateText(locked, clipId, { text: 'x' }), locked);
  assert.equal(ops.updateTransform(locked, clipId, { x: 1 }), locked);
  assert.equal(ops.setClipTiming(locked, clipId, { start: S }), locked);
  assert.equal(ops.removeClip(locked, clipId), locked);
  assert.equal(ops.removeTrack(locked, trackId), locked);
  assert.equal(ops.duplicateClip(locked, clipId), null);
});

test('duplicate follows the original and uses a new track when blocked', () => {
  const a = ops.addTextClip(createProject(), 0, style);
  const copy = ops.duplicateClip(a.project, a.clipId)!;
  assert.equal(ops.findClip(copy.project, copy.clipId)?.start, 3 * S);
  assert.equal(copy.project.tracks.length, a.project.tracks.length);
  const blocked = ops.duplicateClip(copy.project, a.clipId)!;
  assert.equal(blocked.project.tracks.length, a.project.tracks.length + 1);
});

test('hidden tracks and clip ends are not drawn', () => {
  const { project, clipId } = ops.addTextClip(createProject(), 0, style);
  assert.equal(visibleClips(project, 3 * S - 1).length, 1);
  assert.equal(visibleClips(project, 3 * S).length, 0);
  const hidden = ops.updateTrack(project, ops.findClip(project, clipId)!.trackId, { hidden: true });
  assert.equal(visibleClips(hidden, 0).length, 0);
});

test('one gesture is one undo step', () => {
  let history = startHistory('a');
  history = record(history, 'b', 'drag', 1000);
  history = record(history, 'c', 'drag', 1200);
  history = record(history, 'd', 'drag', 5000);
  assert.equal(history.past.length, 2);
  assert.equal(undo(history).present, 'c');
  assert.equal(undo(undo(history)).present, 'a');
  assert.equal(redo(undo(history)).present, 'd');
  assert.equal(record(history, 'd', null, 6000), history);
  assert.equal(record(undo(history), 'z', null, 6000).future.length, 0);
});

test('saved projects survive a round trip and damaged ones are refused', () => {
  const { project } = ops.addTextClip(createProject(), 0, style);
  const stored = JSON.parse(JSON.stringify(project));
  assert.deepEqual(parseProject(stored), project);
  assert.equal(parseProject(null), null);
  assert.equal(parseProject({ ...stored, schemaVersion: 99 }), null);
  assert.equal(parseProject({ ...stored, tracks: [] }), null);
  assert.equal(parseProject({ ...stored, clips: [{ ...stored.clips[0], start: -5 }] }), null);
});

test('canvas sizes are even and within limits', () => {
  assert.equal(toCanvasSize(1081), 1080);
  assert.equal(toCanvasSize(1), 240);
  assert.equal(toCanvasSize(99999), 3840);
});

test('text wraps on words and keeps line breaks', () => {
  const measure = (line: string) => line.length;
  assert.deepEqual(wrapText('one two three', 7, measure), ['one two', 'three']);
  assert.deepEqual(wrapText('a\n\nb', 7, measure), ['a', '', 'b']);
  assert.deepEqual(wrapText('extraordinary', 5, measure), ['extraordinary']);
});

const asset = (id: string, kind: MediaKind, seconds = 0): MediaAsset => ({ id, kind, name: `${id}.file`, size: 1, duration: seconds * S, width: 1920, height: 1080 });
const withMedia = () => [asset('v', 'video', 10), asset('i', 'image'), asset('a', 'audio', 4)].reduce(ops.addAsset, createProject());

test('adding files one after another builds a sequence on the main track', () => {
  const first = ops.addMediaClip(withMedia(), 0, 'v')!;
  const second = ops.addMediaClip(first.project, 0, 'i')!;
  const a = ops.findClip(second.project, first.clipId)!;
  const b = ops.findClip(second.project, second.clipId)!;
  assert.equal(a.trackId, b.trackId);
  assert.equal(b.start, 10 * S);
  assert.equal(b.duration, ops.IMAGE_CLIP_TICKS);
  assert.equal(second.project.tracks.length, 4);
});

test('overlays sit in front at the playhead, and sound goes on an audio track', () => {
  const base = ops.addMediaClip(withMedia(), 0, 'v')!.project;
  const over = ops.addMediaClip(base, S, 'i', true)!;
  const clip = ops.findClip(over.project, over.clipId)!;
  assert.equal(clip.start, S);
  assert.equal(visibleClips(over.project, 2 * S).at(-1)?.id, clip.id);
  const sound = ops.addMediaClip(base, S, 'a', true)!;
  assert.equal(ops.findTrack(sound.project, ops.findClip(sound.project, sound.clipId)!.trackId)?.kind, 'audio');
});

test('a locked main track gets a new track instead', () => {
  const project = withMedia();
  const main = project.tracks.find((t) => t.kind === 'video')!;
  const result = ops.addMediaClip(ops.updateTrack(project, main.id, { locked: true }), 0, 'v')!;
  assert.notEqual(ops.findClip(result.project, result.clipId)!.trackId, main.id);
});

test('video cannot run longer than its file, but an image can', () => {
  const video = ops.addMediaClip(withMedia(), 0, 'v')!;
  assert.equal(ops.setClipTiming(video.project, video.clipId, { duration: 99 * S }), video.project);
  const image = ops.addMediaClip(withMedia(), 0, 'i')!;
  assert.equal(ops.findClip(ops.setClipTiming(image.project, image.clipId, { duration: 99 * S }), image.clipId)?.duration, 99 * S);
});

test('deleting a file removes its clips unless a track is locked', () => {
  const { project, clipId } = ops.addMediaClip(withMedia(), 0, 'v')!;
  const removed = ops.removeAsset(project, 'v');
  assert.equal(removed.clips.length, 0);
  assert.equal(removed.media.length, 2);
  const locked = ops.updateTrack(project, ops.findClip(project, clipId)!.trackId, { locked: true });
  assert.equal(ops.removeAsset(locked, 'v'), locked);
});

test('undo never removes an imported file', () => {
  let history = record(startHistory(createProject()), createProject('two'), null, 0);
  history = amend(history, (project) => ops.addAsset(project, asset('v', 'video', 1)));
  assert.equal(undo(history).present.media.length, 1);
});

test('projects from version 1 still open', () => {
  const { project } = ops.addTextClip(createProject(), 0, style);
  const old = JSON.parse(JSON.stringify({ ...project, schemaVersion: 1, media: undefined, tracks: project.tracks.map(({ muted: _, ...t }) => t) }));
  assert.deepEqual(parseProject(old), project);
  const media = ops.addMediaClip(withMedia(), 0, 'v')!.project;
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(media))), media);
  assert.equal(parseProject({ ...media, media: [] }), null);
});

test('file kinds come from the type, then the name', () => {
  assert.equal(kindOf({ name: 'a.bin', type: 'video/mp4' }), 'video');
  assert.equal(kindOf({ name: 'CLIP.MOV', type: '' }), 'video');
  assert.equal(kindOf({ name: 'notes.pdf', type: 'application/pdf' }), null);
});

test('fit shows everything and fill leaves no gaps', () => {
  const wide = { width: 1920, height: 1080 };
  const fit = containSize(wide, 1080, 1920);
  assert.equal(fit.width, 1080);
  assert.equal(fit.height * coverScale(wide, 1080, 1920), 1920);
});
