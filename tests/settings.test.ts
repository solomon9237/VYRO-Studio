import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as ops from '../src/core/operations.ts';
import { createProject, parseProject } from '../src/core/project.ts';
import { TICKS_PER_SECOND } from '../src/core/time.ts';
import { withEnding } from '../src/engine/ending.ts';
import { VERSION } from '../src/version.ts';

test('the version shown is the version released', async () => {
  assert.equal((JSON.parse(await readFile('package.json', 'utf8')) as { version: string }).version, VERSION);
});

test('an ending comes after the video, in front, and changes nothing else', () => {
  const project = ops.addTextClip(createProject(), 0, { text: 'Hi', fontSize: 80, bold: true, y: 0 }).project;
  const length = ops.projectDuration(project);
  const ended = withEnding(project, '@asu.tech');
  assert.equal(ops.projectDuration(ended), length + 2.5 * TICKS_PER_SECOND);
  assert.ok(project.clips.every((clip) => ended.clips.includes(clip)));
  assert.equal(ended.clips.filter((clip) => clip.start >= length).length, 3);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(ended))), ended);
  assert.equal(withEnding(project, ' ').clips.length, project.clips.length + 2);
  const empty = createProject();
  assert.equal(withEnding(empty, 'x'), empty);
});
