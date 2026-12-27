import { expect, test } from 'playwright/test';
import { media, openApp } from './helpers.ts';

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
