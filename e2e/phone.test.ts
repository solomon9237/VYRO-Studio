import { expect } from 'playwright/test';
import type { CDPSession, Page } from 'playwright/test';
import { media, openApp, test } from './helpers.ts';

type Point = [x: number, y: number];

/** Real touches, so the browser scrolls and pinches as it would on a phone. */
async function touch(page: Page, client: CDPSession, from: Point[], to: Point[]): Promise<void> {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const steps = 12;
  await send('touchStart', from);
  for (let i = 1; i <= steps; i += 1) {
    await send('touchMove', from.map(([x, y], n) => [x + ((to[n]![0] - x) * i) / steps, y + ((to[n]![1] - y) * i) / steps]));
    await page.waitForTimeout(16);
  }
  await send('touchEnd', []);
  await page.waitForTimeout(400);
}

test('the timeline slides, pinches, trims and closes up by touch', async ({ page, context }) => {
  await page.goto('./');
  await page.getByLabel('New video').setInputFiles([media('flash.mp4'), media('yellow.png')]);
  await page.getByRole('button', { name: 'Skip' }).tap();
  const video = page.getByRole('button', { name: 'Video clip: flash.mp4' });
  const image = page.getByRole('button', { name: 'Image clip: yellow.png' });
  await expect(image).toHaveCount(1);
  const client = await context.newCDPSession(page);
  const time = page.getByRole('region', { name: 'Preview' }).locator('p');
  const boxOf = async (clip: typeof video) => (await clip.boundingBox())!;

  const start = await boxOf(video);
  const y = start.y + 20;
  await expect(time).toHaveText(/^00:00:00/);
  await touch(page, client, [[300, y]], [[200, y]]);
  await expect(time).not.toHaveText(/^00:00:00/);

  await touch(page, client, [[160, y], [230, y]], [[120, y], [270, y]]);
  const wide = await boxOf(video);
  expect(wide.width).toBeGreaterThan(start.width * 1.5);
  await page.getByRole('button', { name: 'Zoom out' }).tap();
  await page.getByRole('button', { name: 'Zoom out' }).tap();

  await video.tap();
  const before = await boxOf(video);
  const handle = (await page.locator('[data-handle=end]').boundingBox())!;
  await touch(page, client, [[handle.x + 8, y]], [[handle.x - 40, y]]);
  const after = await boxOf(video);
  expect(after.width).toBeLessThan(before.width - 30);
  // Whatever follows stays against the shortened clip.
  expect(Math.abs((await boxOf(image)).x - (after.x + after.width))).toBeLessThan(4);
});

test('a video can be imported, trimmed, split and exported by touch', async ({ page }) => {
  const errors = await openApp(page);
  const bar = page.getByRole('navigation', { name: 'Editing tools' });
  await bar.getByRole('button', { name: 'Media' }).tap();
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles(media('flash.mp4'));
  await page.getByRole('button', { name: 'Add flash.mp4 to timeline' }).tap();
  const clip = page.getByRole('button', { name: 'Video clip: flash.mp4' });
  await expect(clip).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  for (let i = 0; i < 20; i += 1) await page.getByRole('button', { name: 'Next frame' }).tap();
  await bar.getByRole('button', { name: 'Split' }).tap();
  await expect(clip).toHaveCount(2);
  await bar.getByRole('button', { name: 'Delete' }).tap();
  await expect(clip).toHaveCount(1);

  await page.getByRole('button', { name: 'Export', exact: true }).tap();
  await page.getByRole('button', { name: '720p', exact: true }).tap();
  await page.getByRole('button', { name: 'Export video' }).tap();
  await expect(page.getByRole('link', { name: 'Download video' })).toBeVisible({ timeout: 45_000 });
  expect(errors).toEqual([]);
});

test('the video shape is chosen under Canvas', async ({ page }) => {
  await openApp(page);
  await page.getByRole('navigation', { name: 'Editing tools' }).getByRole('button', { name: 'Canvas' }).tap();
  const preview = page.getByRole('img', { name: 'Video preview' });
  const shape = async () => { const box = (await preview.boundingBox())!; return box.width / box.height; };
  for (const [name, ratio] of [['16:9', 16 / 9], ['1:1', 1], ['4:5', 4 / 5], ['9:16', 9 / 16]] as const) {
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).tap();
    await expect.poll(shape).toBeCloseTo(ratio, 1);
  }
});

test('dragging the home screen down refreshes the site', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.getByLabel('New video')).toBeVisible();
  const client = await context.newCDPSession(page);
  let loads = 0;
  page.on('load', () => loads++);
  // A short drag, and a drag up, do nothing.
  await touch(page, client, [[200, 200]], [[200, 250]]);
  await touch(page, client, [[200, 600]], [[200, 300]]);
  // Down again from further along the page only scrolls back.
  await touch(page, client, [[200, 300]], [[200, 500]]);
  expect(loads).toBe(0);
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0));

  await page.getByRole('button', { name: 'Library', exact: true }).tap();
  await touch(page, client, [[200, 300]], [[200, 560]]);
  await expect.poll(() => loads).toBe(1);
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();

  // Without a connection the page stays, instead of being replaced by an error.
  await context.setOffline(true);
  await touch(page, client, [[200, 300]], [[200, 560]]);
  await expect(page.getByRole('alert')).toContainText('could not be refreshed');
  expect(loads).toBe(1);
  await context.setOffline(false);
});
