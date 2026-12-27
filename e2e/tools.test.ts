import { expect } from 'playwright/test';
import type { Page } from 'playwright/test';
import { expectColor, media, previewColor, test } from './helpers.ts';

/** A picture with a green edge and a red middle. */
async function greenScreen(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#20c040';
    ctx.fillRect(0, 0, 400, 400);
    ctx.fillStyle = '#c03030';
    ctx.fillRect(120, 120, 160, 160);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return { name: 'green.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

const clips = (page: Page) => page.getByRole('button', { name: /^(Video|Image|Audio|Text) clip: / });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vyro.preferences', JSON.stringify({ tourSeen: true })));
  await page.goto('./');
});

test('every home tool opens something or says why it cannot', async ({ page }) => {
  const tools = page.getByRole('region', { name: 'Tools' });
  await expect(tools.locator('input[type=file], button')).toHaveCount(18);
  for (const name of ['AI generator', 'AI photo editor', 'Avatar tools', 'Generate media']) {
    await tools.getByRole('button', { name: `${name}, not available yet` }).click();
    await expect(page.getByRole('dialog').getByText('Not available yet')).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  }
  for (const name of ['Photo tools', 'Shoot and record', 'Auto clipper', 'Space', 'Record', 'Desktop editor']) {
    await tools.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  }
});

test('a plain background is found and removed', async ({ page }) => {
  await page.getByLabel('Remove background', { exact: true }).setInputFiles(await greenScreen(page));
  await expectColor(page, [32, 192, 64], 0.5, 0.1);
  await page.getByText('Remove background', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Remove background' }).click();
  await expectColor(page, [0, 0, 0], 0.5, 0.1);
  await expectColor(page, [192, 48, 48]);
});

test('AutoCut shortens every clip and closes them up', async ({ page }) => {
  await page.getByLabel('AutoCut', { exact: true }).setInputFiles([media('flash.mp4'), media('yellow.png')]);
  await expect(page.getByRole('status').filter({ hasText: '…' })).toHaveCount(0);
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Preview' }).locator('p').first()).toContainText('/ 00:04:');
});

test('a template is filled with the chosen picture', async ({ page }) => {
  await page.getByRole('button', { name: 'Marketing tools' }).click();
  await page.getByLabel('Use the New arrival template').setInputFiles(media('yellow.png'));
  await expect(page.getByLabel('Project name')).toHaveValue('New arrival');
  await expect(page.getByRole('button', { name: 'Text clip: NEW IN' })).toBeVisible();
  await expect(clips(page)).toHaveCount(6);
  const [red = 0, green = 0] = await previewColor(page);
  expect(red + green).toBeGreaterThan(200);
});

test('a cover is offered as an image', async ({ page }) => {
  await page.getByLabel('Cover maker', { exact: true }).setInputFiles(media('yellow.png'));
  await expect(page.getByRole('button', { name: 'Text clip: YOUR TITLE' })).toBeVisible();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Download image' })).toBeVisible();
});

test('a voice recording becomes a clip', async ({ page }) => {
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.getByRole('button', { name: 'Use in a new project' }).click();
  await expect(page.getByRole('button', { name: /^Audio clip: Voice/ })).toBeVisible();
});

test('home opens with the portrait above the two main buttons', async ({ page }) => {
  const portrait = page.getByRole('img', { name: 'Alexander, who made VYRO Studio' });
  await expect(portrait).toBeVisible();
  expect(await portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  // The portrait must never catch taps meant for the buttons in front of it.
  await page.getByLabel('Edit photo').click({ trial: true });
  await page.getByLabel('New video').click({ trial: true });
});
