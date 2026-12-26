import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ops from '../src/core/operations.ts';
import { createProject, parseProject, toCanvasSize } from '../src/core/project.ts';
import { formatTimecode, snapToFrame, TICKS_PER_SECOND, ticksPerFrame } from '../src/core/time.ts';
import { visibleClips } from '../src/engine/compositor.ts';
import { wrapText } from '../src/engine/textLayout.ts';
import { cropToAspect, croppedSize, gainAt, isTimed, sourceAt } from '../src/core/source.ts';
import { snap, snapTargets } from '../src/core/snapping.ts';
import { amend, closeGesture, record, redo, startHistory, undo } from '../src/store/history.ts';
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

const trackOf = (project: ReturnType<typeof createProject>, kind: string) => project.tracks.find((t) => t.kind === kind)!.id;

test('a moved clip settles in the nearest space it fits', () => {
  const a = ops.addTextClip(createProject(), 0, style); // 0-3
  const b = ops.addTextClip(a.project, 5 * S, style); // 5-8
  const c = ops.addTextClip(b.project, 20 * S, style); // 20-23
  const track = ops.findClip(c.project, c.clipId)!.trackId;
  const to = (seconds: number) => ops.findClip(ops.moveClip(c.project, c.clipId, { trackId: track, start: seconds * S }), c.clipId)!.start / S;
  assert.equal(to(12), 12);
  assert.equal(to(6), 8); // the 3-5 gap is too small
  assert.equal(to(-4), 8);
});

test('clips move only to tracks that can hold them', () => {
  const { project, clipId } = ops.addMediaClip(withMedia(), 0, 'v')!;
  const over = ops.moveClip(project, clipId, { trackId: trackOf(project, 'overlay'), start: S });
  assert.equal(ops.findClip(over, clipId)!.trackId, trackOf(project, 'overlay'));
  assert.equal(ops.moveClip(project, clipId, { trackId: trackOf(project, 'audio'), start: S }), project);
  const locked = ops.updateTrack(project, trackOf(project, 'overlay'), { locked: true });
  assert.equal(ops.moveClip(locked, clipId, { trackId: trackOf(project, 'overlay'), start: S }), locked);
});

test('trimming the start keeps the end and the picture in place', () => {
  const { project, clipId } = ops.addMediaClip(withMedia(), 0, 'v')!;
  const trimmed = ops.trimClip(project, clipId, 'start', 4 * S);
  const clip = ops.findClip(trimmed, clipId)!;
  assert.deepEqual([clip.start, clip.duration, clip.kind === 'video' && clip.sourceStart], [4 * S, 6 * S, 4 * S]);
  // Dragged back out, it stops where the file begins.
  const moved = ops.moveClip(trimmed, clipId, { trackId: clip.trackId, start: 20 * S });
  const back = ops.findClip(ops.trimClip(moved, clipId, 'start', 0), clipId)!;
  assert.deepEqual([back.start, back.duration, back.kind === 'video' && back.sourceStart], [16 * S, 10 * S, 0]);
  assert.equal(ops.findClip(ops.trimClip(project, clipId, 'start', 99 * S), clipId)!.duration, 20);
  assert.equal(ops.findClip(ops.trimClip(project, clipId, 'end', -5), clipId)!.duration, 20);
  // The end cannot run past the file after a start trim.
  assert.equal(ops.trimClip(trimmed, clipId, 'end', 99 * S), trimmed);
});

test('splitting continues the source without a gap', () => {
  const { project, clipId } = ops.addMediaClip(withMedia(), 0, 'v')!;
  const result = ops.splitClip(project, clipId, 4 * S)!;
  const [a, b] = [ops.findClip(result.project, clipId)!, ops.findClip(result.project, result.clipId)!];
  assert.deepEqual([a.start, a.duration, b.start, b.duration], [0, 4 * S, 4 * S, 6 * S]);
  assert.equal(b.kind === 'video' && b.sourceStart, 4 * S);
  assert.equal(ops.splitClip(project, clipId, 0), null);
  assert.equal(ops.splitClip(project, clipId, 10 * S), null);
});

test('split picks the selected clip, or the only one there', () => {
  const one = ops.addMediaClip(withMedia(), 0, 'v')!;
  assert.deepEqual(ops.splitTarget(one.project, null, S), { clipId: one.clipId });
  assert.ok('reason' in ops.splitTarget(one.project, one.clipId, 50 * S));
  const two = ops.addTextClip(one.project, 0, style);
  assert.ok('reason' in ops.splitTarget(two.project, null, S));
  assert.deepEqual(ops.splitTarget(two.project, two.clipId, S), { clipId: two.clipId });
});

test('snapping picks the closest edge in reach', () => {
  const { project, clipId } = ops.addTextClip(createProject(), 5 * S, style);
  assert.deepEqual(snap([4 * S, 5 * S - 10], snapTargets(project, 0, null), 50), { shift: 10, at: 5 * S });
  assert.deepEqual(snap([4 * S], snapTargets(project, 0, null), 50), { shift: 0, at: null });
  assert.deepEqual(snap([5 * S - 10], snapTargets(project, 0, clipId), 50), { shift: 0, at: null });
});

test('sound tracks cannot be moved above picture tracks', () => {
  const project = createProject();
  assert.deepEqual(ops.shiftTrack(project, trackOf(project, 'video'), -1).tracks.map((t) => t.kind), ['text', 'video', 'overlay', 'audio']);
  assert.equal(ops.shiftTrack(project, trackOf(project, 'audio'), -1), project);
  assert.equal(ops.shiftTrack(project, trackOf(project, 'text'), -1), project);
});

test('a slow drag is one undo step, and one that ends where it began is none', () => {
  let history = record(startHistory('a'), 'b', 'drag', 0, Infinity);
  history = closeGesture(record(history, 'c', 'drag', 60_000, Infinity));
  assert.deepEqual(history.past, ['a']);
  const back = closeGesture(record(record(startHistory('a'), 'b', 'x', 0, Infinity), 'a', 'x', 1, Infinity));
  assert.equal(back.past.length, 0);
});

test('files land on the chosen track in the nearest space', () => {
  const { project } = ops.addMediaClip(withMedia(), 0, 'v')!;
  const drop = ops.dropMediaClip(project, 'i', trackOf(project, 'video'), 8 * S)!;
  assert.equal(ops.findClip(drop.project, drop.clipId)!.start, 10 * S);
  assert.equal(ops.dropMediaClip(project, 'a', trackOf(project, 'video'), 0), null);
});

const timed = (project: ReturnType<typeof createProject>, id: string) => {
  const clip = ops.findClip(project, id);
  if (!clip || !isTimed(clip)) throw new Error('not a timed clip');
  return clip;
};

test('speed keeps the same part of the file and makes room for later clips', () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const b = ops.addMediaClip(a.project, 0, 'i')!;
  const slow = ops.setSpeed(b.project, a.clipId, 0.5);
  assert.equal(timed(slow, a.clipId).duration, 20 * S);
  assert.equal(ops.findClip(slow, b.clipId)!.start, 20 * S);
  const fast = ops.setSpeed(b.project, a.clipId, 2);
  assert.equal(timed(fast, a.clipId).duration, 5 * S);
  assert.equal(ops.findClip(fast, b.clipId)!.start, 10 * S);
  assert.equal(sourceAt(timed(fast, a.clipId), 2 * S, 20), 4 * S);
  // A sped-up clip cannot be stretched past its file.
  assert.equal(ops.trimClip(fast, a.clipId, 'end', 9 * S), fast);
});

test('trimming a fast clip moves through the file at its speed', () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const trimmed = ops.trimClip(ops.setSpeed(a.project, a.clipId, 2), a.clipId, 'start', S);
  assert.deepEqual([timed(trimmed, a.clipId).sourceStart, timed(trimmed, a.clipId).duration], [2 * S, 4 * S]);
  const back = ops.trimClip(trimmed, a.clipId, 'start', 0);
  assert.equal(timed(back, a.clipId).sourceStart, 0);
});

test('a reversed clip runs from the end of its part to the beginning', () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const reversed = ops.updateMedia(a.project, a.clipId, { reversed: true });
  assert.equal(sourceAt(timed(reversed, a.clipId), 0, 20), 10 * S - 20);
  assert.equal(sourceAt(timed(reversed, a.clipId), 10 * S - 20, 20), 0);
  // Cutting its start removes the end of the file, and the rest stays in place.
  const trimmed = ops.trimClip(reversed, a.clipId, 'start', 3 * S);
  assert.equal(sourceAt(timed(trimmed, a.clipId), 5 * S, 20), sourceAt(timed(reversed, a.clipId), 5 * S, 20));
  const ended = ops.trimClip(reversed, a.clipId, 'end', 6 * S);
  assert.equal(sourceAt(timed(ended, a.clipId), 5 * S, 20), sourceAt(timed(reversed, a.clipId), 5 * S, 20));
  const split = ops.splitClip(reversed, a.clipId, 4 * S)!;
  for (const [id, at] of [[a.clipId, 2 * S], [split.clipId, 7 * S]] as const) {
    assert.equal(sourceAt(timed(split.project, id), at, 20), sourceAt(timed(reversed, a.clipId), at, 20));
  }
  assert.equal(gainAt(timed(reversed, a.clipId), S), 0);
});

test('fades rise and fall, and a split leaves the cut clean', () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const faded = ops.updateMedia(a.project, a.clipId, { volume: 0.8, fadeIn: 2 * S, fadeOut: 4 * S });
  const at = (seconds: number) => Number(gainAt(timed(faded, a.clipId), seconds * S).toFixed(3));
  assert.deepEqual([at(0), at(1), at(5), at(8), at(10)], [0, 0.4, 0.8, 0.4, 0]);
  const split = ops.splitClip(faded, a.clipId, 5 * S)!;
  assert.deepEqual([timed(split.project, a.clipId).fadeIn, timed(split.project, a.clipId).fadeOut], [2 * S, 0]);
  assert.deepEqual([timed(split.project, split.clipId).fadeIn, timed(split.project, split.clipId).fadeOut], [0, 4 * S]);
  assert.deepEqual(ops.joinNext(split.project, a.clipId).clips, faded.clips);
});

test('only parts that continue each other can be joined', () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const twice = ops.addMediaClip(a.project, 0, 'v')!;
  assert.equal(ops.continuation(twice.project, a.clipId), undefined);
  const reversed = ops.updateMedia(a.project, a.clipId, { reversed: true });
  const split = ops.splitClip(reversed, a.clipId, 4 * S)!;
  assert.deepEqual(ops.joinNext(split.project, a.clipId).clips, reversed.clips);
});

test('separated sound matches the video and silences it', () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const trimmed = ops.trimClip(a.project, a.clipId, 'start', 2 * S);
  const result = ops.separateSound(trimmed, a.clipId)!;
  const sound = timed(result.project, result.clipId);
  assert.deepEqual([sound.kind, sound.start, sound.sourceStart, sound.duration], ['audio', 2 * S, 2 * S, 8 * S]);
  assert.equal(timed(result.project, a.clipId).volume, 0);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(result.project))), result.project);
});

test('settings a clip does not have are ignored', () => {
  const image = ops.addMediaClip(withMedia(), 0, 'i')!;
  assert.equal(ops.updateMedia(image.project, image.clipId, { volume: 0.5, reversed: true }), image.project);
});

test('centred crops reach the shape asked for', () => {
  for (const aspect of [9 / 16, 1, 16 / 9, 2.4]) {
    const { width, height } = croppedSize({ width: 1920, height: 1080 }, cropToAspect({ width: 1920, height: 1080 }, aspect));
    assert.ok(Math.abs(width / height - aspect) < 1e-9);
  }
});

test('projects from version 2 still open', () => {
  const project = ops.addMediaClip(ops.addMediaClip(withMedia(), 0, 'v')!.project, 0, 'a')!.project;
  const drop = new Set(['speed', 'volume', 'fadeIn', 'fadeOut', 'crop', 'color', 'reversed']);
  const old = { ...project, schemaVersion: 2, clips: project.clips.map((clip) => Object.fromEntries(Object.entries(clip).filter(([key]) => !drop.has(key)))) };
  assert.deepEqual(parseProject(old), project);
});
