import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ops from '../src/core/operations.ts';
import { createProject, parseProject, toCanvasSize } from '../src/core/project.ts';
import { formatTimecode, snapToFrame, TICKS_PER_SECOND, ticksPerFrame } from '../src/core/time.ts';
import { visibleClips } from '../src/engine/compositor.ts';
import { wrapText } from '../src/engine/textLayout.ts';
import { cropToAspect, croppedSize, gainAt, isTimed, sourceAt, sourceMoment } from '../src/core/source.ts';
import { readBackup, writeBackup } from '../src/core/backup.ts';
import { parseSubtitles, splitScript } from '../src/core/captions.ts';
import { joinsOf, spanOf, transitionTarget } from '../src/core/transitions.ts';
import { motionAt, transformAt } from '../src/core/visual.ts';
import type { VisibleClip } from '../src/core/visual.ts';
import { closeGaps, reorderMain, rippleTrim } from '../src/core/ripple.ts';
import { typedAt, wordAt } from '../src/engine/drawText.ts';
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
  const newer = new Set(['keyframes', 'animation', 'font', 'background', 'outline', 'shadow', 'reveal', 'accent', 'caption']);
  const clips = project.clips.map((clip) => Object.fromEntries(Object.entries(clip).filter(([key]) => !newer.has(key))));
  const old = JSON.parse(JSON.stringify({ ...project, clips, schemaVersion: 1, media: undefined, tracks: project.tracks.map(({ muted: _, ...t }) => t) }));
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
  const reversed = ops.updateClip(a.project, a.clipId, { reversed: true });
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
  const faded = ops.updateClip(a.project, a.clipId, { volume: 0.8, fadeIn: 2 * S, fadeOut: 4 * S });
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
  const reversed = ops.updateClip(a.project, a.clipId, { reversed: true });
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
  assert.equal(ops.updateClip(image.project, image.clipId, { volume: 0.5, reversed: true }), image.project);
});

test('centred crops reach the shape asked for', () => {
  for (const aspect of [9 / 16, 1, 16 / 9, 2.4]) {
    const { width, height } = croppedSize({ width: 1920, height: 1080 }, cropToAspect({ width: 1920, height: 1080 }, aspect));
    assert.ok(Math.abs(width / height - aspect) < 1e-9);
  }
});

test('projects from version 2 still open', () => {
  const project = ops.addMediaClip(ops.addMediaClip(withMedia(), 0, 'v')!.project, 0, 'a')!.project;
  const drop = new Set(['keyframes', 'animation', 'filter', 'effects', 'transition', 'speed', 'volume', 'fadeIn', 'fadeOut', 'crop', 'color', 'reversed']);
  const old = { ...project, schemaVersion: 2, clips: project.clips.map((clip) => Object.fromEntries(Object.entries(clip).filter(([key]) => !drop.has(key)))) };
  assert.deepEqual(parseProject(old), project);
});

const seen = (project: ReturnType<typeof createProject>, id: string) => ops.findClip(project, id) as VisibleClip;
const pair = () => {
  const a = ops.addMediaClip(withMedia(), 0, 'v')!;
  const b = ops.addMediaClip(a.project, 0, 'i')!;
  return { project: b.project, a: a.clipId, b: b.clipId };
};

test('a transition covers both sides of a cut, no longer than either clip', () => {
  const { project, a, b } = pair();
  const joined = ops.setTransition(project, b, { kind: 'dissolve', duration: S });
  assert.deepEqual(joinsOf(joined).map(({ start, end }) => [start, end]), [[9.5 * S, 10.5 * S]]);
  assert.deepEqual([spanOf(joined, seen(joined, a)).to, spanOf(joined, seen(joined, b)).from], [10.5 * S, 9.5 * S]);
  const long = ops.setTransition(project, b, { kind: 'wipe', duration: 99 * S });
  assert.deepEqual(joinsOf(long).map(({ start, end }) => [start, end]), [[7.5 * S, 12.5 * S]]);
  // The first clip has nothing before it.
  assert.equal(ops.setTransition(project, a, { kind: 'fade', duration: S }), project);
  // Moving the clips apart stops the transition, and moving them back restores it.
  const apart = ops.setClipTiming(joined, b, { start: 12 * S });
  assert.equal(joinsOf(apart).length, 0);
  assert.equal(joinsOf(ops.setClipTiming(apart, b, { start: 10 * S })).length, 1);
});

test('transitions act on the cut beside the selected clip', () => {
  const { project, a, b } = pair();
  assert.deepEqual(transitionTarget(project, b), { clipId: b });
  assert.deepEqual(transitionTarget(project, a), { clipId: b });
  assert.ok('reason' in transitionTarget(project, null));
  assert.equal(ops.setAllTransitions(project, seen(project, a).trackId, { kind: 'zoom', duration: S }).clips.filter((c) => 'transition' in c && c.transition).length, 1);
});

test('a transition past the end of a file holds the last picture', () => {
  const { project, a } = pair();
  const clip = timed(project, a);
  assert.deepEqual(sourceMoment(clip, 10 * S + 100, 20, 10 * S), { at: 10 * S - 20, held: true });
  assert.deepEqual(sourceMoment(clip, -100, 20, 10 * S), { at: 0, held: true });
  const trimmed = ops.trimClip(project, a, 'end', 6 * S);
  assert.deepEqual(sourceMoment(timed(trimmed, a), 6 * S + 100, 20, 10 * S), { at: 6 * S + 100, held: false });
  assert.equal(gainAt(clip, 10 * S + 100), 0);
});

test('keyframes move a clip steadily and record later changes', () => {
  const { project, b } = pair(); // 10s to 15s
  let next = ops.toggleKeyframe(project, b, 10 * S);
  next = ops.updateTransform(next, b, { x: 0.4, scale: 2 }, 12 * S);
  assert.equal(seen(next, b).keyframes.length, 2);
  assert.deepEqual([transformAt(seen(next, b), 11 * S).x, transformAt(seen(next, b), 11 * S).scale], [0.2, 1.5]);
  assert.equal(transformAt(seen(next, b), 14 * S).x, 0.4);
  // Moving the clip carries the movement along. Trimming its start does not shift it.
  assert.equal(transformAt(seen(ops.setClipTiming(next, b, { start: 20 * S }), b), 21 * S).x, 0.2);
  const trimmed = ops.trimClip(next, b, 'start', 11 * S);
  assert.equal(transformAt(seen(trimmed, b), 11 * S).x, 0.2);
  const split = ops.splitClip(next, b, 11 * S)!;
  assert.equal(transformAt(seen(split.project, split.clipId), 11.5 * S).x.toFixed(3), '0.300');
  assert.deepEqual(ops.joinNext(split.project, b).clips, next.clips);
  const still = ops.clearKeyframes(next, b, 11 * S);
  assert.deepEqual([seen(still, b).keyframes.length, seen(still, b).transform.x], [0, 0.2]);
  const none = ops.toggleKeyframe(ops.toggleKeyframe(project, b, 11 * S), b, 11 * S);
  assert.deepEqual(none.clips, project.clips);
});

test('speeding a clip up squeezes its keyframes with it', () => {
  const { project, a } = pair();
  const moving = ops.updateTransform(ops.toggleKeyframe(project, a, 0), a, { x: 1 }, 4 * S);
  assert.equal(transformAt(seen(ops.setSpeed(moving, a, 2), a), S).x, 0.5);
});

test('entrances and exits start and end in place', () => {
  const { project, b } = pair();
  const next = ops.updateClip(project, b, { animation: { in: 'fade', inTicks: S, out: 'slide-up', outTicks: S } });
  const at = (seconds: number) => motionAt(seen(next, b), seconds * S);
  assert.deepEqual([at(10).opacity, at(10.5).opacity, at(12).opacity, at(12).y], [0, 0.5, 1, 0]);
  assert.ok(at(14.7).y > 0 && at(14.7).opacity < 1);
  assert.equal(motionAt(seen(next, b), 10 * S, { in: true }).opacity, 1);
  for (const kind of ['zoom', 'pop'] as const) {
    const popped = ops.updateClip(project, b, { animation: { in: kind, inTicks: S, out: 'none', outTicks: S } });
    assert.equal(motionAt(seen(popped, b), 11 * S).scale, 1);
    assert.ok(motionAt(seen(popped, b), 10 * S).scale >= 0);
  }
});

test('subtitle files are read, and bad ones give nothing', () => {
  const srt = '1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Hello</i>\r\nthere\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,250\r\nBye';
  assert.deepEqual(parseSubtitles(srt), [{ start: 900, duration: 900, text: 'Hello\nthere' }, { start: 36000, duration: 1350, text: 'Bye' }]);
  assert.deepEqual(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000 align:start\nHi'), [{ start: 600, duration: 600, text: 'Hi' }]);
  assert.deepEqual(parseSubtitles('just some text'), []);
});

test('a script becomes short captions in order', () => {
  const lines = splitScript('Welcome to Lagos. This is a much longer sentence that will need more than one caption!', S);
  assert.equal(lines[0]?.text, 'Welcome to Lagos.');
  assert.equal(lines[0]?.start, S);
  assert.ok(lines.every((line) => line.text.split(' ').length <= 7));
  assert.equal(lines.map((line) => line.text).join(' ').split(' ').length, 16);
  lines.slice(1).forEach((line, i) => assert.equal(line.start, lines[i]!.start + lines[i]!.duration));
});

test('captions share a track and a look', () => {
  const look = { text: '', fontSize: 60, bold: true, y: 0.3 };
  const line = (start: number) => ({ start: start * S, duration: S, text: `At ${start}` });
  const first = ops.addCaptions(createProject(), [line(0), line(1)], look);
  assert.deepEqual(new Set(first.clips.map((c) => c.trackId)).size, 1);
  const styled = ops.styleCaptions(first, { color: '#ff0000', text: 'ignored' });
  assert.deepEqual(ops.captionsOf(styled).map((c) => [c.color, c.text]), [['#ff0000', 'At 0'], ['#ff0000', 'At 1']]);
  const more = ops.addCaptions(styled, [line(5)], look);
  assert.deepEqual([ops.captionsOf(more).at(-1)?.color, new Set(more.clips.map((c) => c.trackId)).size], ['#ff0000', 1]);
  assert.equal(new Set(ops.addCaptions(more, [line(5)], look).clips.map((c) => c.trackId)).size, 2);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(more))), more);
});

test('stickers go on overlay tracks and can be saved', () => {
  const { project, clipId } = ops.addSticker(createProject(), S, 'star');
  assert.equal(ops.findTrack(project, seen(project, clipId).trackId)?.kind, 'overlay');
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))), project);
});

test('words follow the time, and typing finishes early', () => {
  assert.deepEqual([wordAt(['a', 'longer', 'b'], 0), wordAt(['a', 'longer', 'b'], 0.5), wordAt(['a', 'longer', 'b'], 1)], [0, 1, 2]);
  assert.deepEqual([typedAt(100, 0, S), typedAt(100, 0.7 * S, S)], [0, 100]);
});

test('a backup restores the project and every file exactly', async () => {
  const project = ops.addMediaClip(withMedia(), 0, 'v')!.project;
  const files = [
    { id: 'v', file: new Blob([new Uint8Array(5000).fill(7)], { type: 'video/mp4' }), thumbnail: new Blob(['small']) },
    { id: 'a', file: new Blob(['sound'], { type: 'audio/mpeg' }), thumbnail: null },
  ];
  const backup = writeBackup(project, files);
  const restored = await readBackup(backup);
  assert.deepEqual(restored.project, project);
  assert.deepEqual(restored.files.map(({ id, file, thumbnail }) => [id, file.type, file.size, thumbnail?.size]), [['v', 'video/mp4', 5000, 5], ['a', 'audio/mpeg', 5, undefined]]);
  assert.equal(await restored.files[1]!.file.text(), 'sound');
  assert.equal(await restored.files[0]!.thumbnail!.text(), 'small');
  await assert.rejects(readBackup(backup.slice(0, backup.size - 1)), /incomplete/);
  await assert.rejects(readBackup(backup.slice(0, 60)), /incomplete/);
  await assert.rejects(readBackup(new Blob(['a video, not a backup'])), /not a VYRO Studio backup/);
  await assert.rejects(readBackup(new Blob([])), /not a VYRO Studio backup/);
});

/** Three videos end to end on the main track, of 4, 4 and 4 seconds, and a title over the last. */
function mainVideo() {
  let project = withMedia();
  const ids: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const added = ops.addMediaClip(project, ops.mainEnd(project), 'v')!;
    project = ops.setClipTiming(added.project, added.clipId, { duration: 4 * S });
    ids.push(added.clipId);
  }
  const title = ops.addTextClip(project, 9 * S, style);
  return { project: title.project, ids: ids as [string, string, string], title: title.clipId };
}
const startsOf = (project: ReturnType<typeof createProject>, ids: string[]) => ids.map((id) => ops.findClip(project, id)!.start / S);

test('the main video closes up after a clip is deleted, and its titles follow', () => {
  const { project, ids, title } = mainVideo();
  assert.deepEqual(startsOf(project, [...ids, title]), [0, 4, 8, 9]);
  const closed = closeGaps(project, ops.removeClip(project, ids[0]));
  assert.deepEqual(startsOf(closed, [ids[1], ids[2], title]), [0, 4, 5]);
});

test('gaps left on purpose stay', () => {
  const { project, ids } = mainVideo();
  const apart = ops.moveClip(project, ids[2], { trackId: ops.findClip(project, ids[2])!.trackId, start: 20 * S });
  assert.deepEqual(startsOf(closeGaps(apart, ops.removeClip(apart, ids[0])), [ids[1], ids[2]]), [0, 16]);
});

test('trimming the main video moves what follows, both shorter and longer', () => {
  const { project, ids, title } = mainVideo();
  const shorter = rippleTrim(project, ids[0], 'end', 1 * S);
  assert.deepEqual(startsOf(shorter, [...ids, title]), [0, 1, 5, 6]);
  assert.deepEqual(startsOf(rippleTrim(shorter, ids[0], 'end', 3 * S), [...ids, title]), [0, 3, 7, 8]);
  const later = rippleTrim(project, ids[0], 'start', 1 * S);
  const first = ops.findClip(later, ids[0])!;
  assert.deepEqual([first.start, first.duration, isTimed(first) && first.sourceStart], [0, 3 * S, 1 * S]);
  assert.deepEqual(startsOf(later, [...ids, title]), [0, 3, 7, 8]);
  // The part that was cut can be pulled back, and no more than that.
  assert.equal(ops.findClip(rippleTrim(later, ids[0], 'start', -5 * S), ids[0])!.duration, 4 * S);
});

test('main clips change places when dragged past each other', () => {
  const { project, ids } = mainVideo();
  assert.deepEqual(startsOf(reorderMain(project, ids[2], 0), ids), [4, 8, 0]);
  assert.deepEqual(startsOf(reorderMain(project, ids[0], 5 * S), ids), [4, 0, 8]);
  assert.equal(reorderMain(project, ids[1], 4.5 * S), project);
});

test('a picture can move in front of the main video and back', () => {
  const { project, ids } = mainVideo();
  const front = ops.switchLayer(project, ids[1]);
  assert.ok(ops.isOverlay(front, ops.findClip(front, ids[1])!));
  const back = ops.switchLayer(front, ids[1]);
  assert.equal(ops.isOverlay(back, ops.findClip(back, ids[1])!), false);
  assert.equal(ops.pictureUnder(front, 5 * S)?.id, ids[1]);
});
