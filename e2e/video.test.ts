import { readFile } from 'node:fs/promises';
import { expect } from 'playwright/test';
import type { Page } from 'playwright/test';
import { addToTimeline, expectColor, importFiles, openApp, previewColor, test } from './helpers.ts';

async function exportVideo(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: '720p', exact: true }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  const link = page.getByRole('link', { name: 'Download video' });
  await expect(link).toBeVisible({ timeout: 45_000 });
  const waiting = page.waitForEvent('download');
  await link.click();
  return (await (await waiting).path())!;
}

/** Plays an exported file in the browser and reports what is in it. */
async function inspect(page: Page, path: string) {
  const file = (await readFile(path)).toString('base64');
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const video = document.createElement('video');
    video.muted = true;
    video.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error('The export does not play')); });
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 9;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const light = async (time: number) => {
      video.currentTime = time;
      await new Promise((resolve) => { video.onseeked = resolve; });
      ctx.drawImage(video, 0, 0, 16, 9);
      return ctx.getImageData(8, 4, 1, 1).data[0]!;
    };
    const lights: Record<string, number> = {};
    for (const frame of [28, 29, 30, 31, 32]) lights[frame] = await light((frame + 0.5) / 30);

    const sound = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes.buffer.slice(0));
    const samples = sound.getChannelData(0);
    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, lights, beepAt: samples.findIndex((sample) => Math.abs(sample) > 0.25) / 48_000 };
  }, file);
}

test('an exported MP4 has every frame in place and its sound in time', async ({ page }) => {
  const errors = await openApp(page);
  await importFiles(page, 'flash.mp4');
  await page.getByLabel('Aspect ratio').selectOption('16:9');
  await addToTimeline(page, 'flash.mp4');
  const result = await inspect(page, await exportVideo(page));
  expect([result.width, result.height]).toEqual([1280, 720]);
  expect(result.duration).toBeCloseTo(4, 1);
  // The file flashes white for one frame, with a beep, exactly one second in.
  expect(result.lights[30]).toBeGreaterThan(200);
  for (const frame of [28, 29, 31, 32]) expect(result.lights[frame]).toBeLessThan(130);
  expect(Math.abs(result.beepAt - 1)).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});

test('video plays through a transition without going black', async ({ page }) => {
  const errors = await openApp(page);
  await importFiles(page, 'blue.webm', 'yellow.png');
  await addToTimeline(page, 'yellow.png');
  await addToTimeline(page, 'blue.webm');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add transition' }).click();
  await page.getByRole('button', { name: 'Dissolve', exact: true }).click();
  const seen: number[][] = [];
  while (await page.getByRole('button', { name: 'Pause', exact: true }).isVisible()) {
    seen.push(await previewColor(page));
    await page.waitForTimeout(50);
  }
  expect(seen.length).toBeGreaterThan(5);
  expect(seen.filter((color) => Math.max(...color) < 60)).toEqual([]);
  await expectColor(page, [0, 0, 255]);
  expect(errors).toEqual([]);
});

test('an export can be cancelled', async ({ page }) => {
  await openApp(page);
  await importFiles(page, 'flash.mp4');
  await addToTimeline(page, 'flash.mp4');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await expect(page.getByRole('button', { name: 'Export video' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a device that starts slowly plays without jumping', async ({ page }) => {
  await page.addInitScript(() => {
    const report = { jumps: 0 };
    Object.assign(window, { report });
    const media = HTMLMediaElement.prototype;
    const time = Object.getOwnPropertyDescriptor(media, 'currentTime')!;
    const paused = Object.getOwnPropertyDescriptor(media, 'paused')!;
    const { play, pause } = media;
    const waiting = new WeakMap<HTMLMediaElement, number>();
    Object.defineProperty(media, 'currentTime', { get: time.get, set(this: HTMLMediaElement, value) { if (!this.paused) report.jumps += 1; time.set!.call(this, value); } });
    Object.defineProperty(media, 'paused', { get(this: HTMLMediaElement) { return !waiting.has(this) && paused.get!.call(this); } });
    media.play = function () {
      return new Promise((resolve, reject) => {
        waiting.set(this, window.setTimeout(() => { waiting.delete(this); play.call(this).then(resolve, reject); }, 350));
      });
    };
    media.pause = function () { clearTimeout(waiting.get(this)); waiting.delete(this); pause.call(this); };
  });
  await openApp(page);
  await importFiles(page, 'flash.mp4');
  await addToTimeline(page, 'flash.mp4');
  await addToTimeline(page, 'flash.mp4');
  await page.getByRole('button', { name: 'Go to start' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(5500);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.waitForTimeout(300);
  const { jumps } = await page.evaluate(() => (window as unknown as { report: { jumps: number } }).report);
  // Each jump is a click in the sound and a stutter in the picture.
  expect(jumps).toBe(0);
});
