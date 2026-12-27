import { expect } from 'playwright/test';
import { media, test } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('vyro.preferences')) localStorage.setItem('vyro.preferences', JSON.stringify({ tourSeen: true })); });
  await page.goto('./');
});

test('every settings page opens and leads back', async ({ page }) => {
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog');
  for (const name of ['Add to Home Screen', 'Help Center', 'Trust Center', 'Terms and Policies', 'Clear cache']) {
    await settings.getByRole('button', { name, exact: true }).click();
    await expect(settings.getByRole('heading', { name, level: 2 })).toBeVisible();
    await settings.getByRole('button', { name: 'Back' }).click();
  }
  await expect(settings.getByText('Version')).toBeVisible();
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toHaveCount(0);
});

test('the ending is added to exports only when asked for', async ({ page }) => {
  await page.getByLabel('New video').setInputFiles(media('yellow.png'));
  await expect(page.getByRole('button', { name: 'Image clip: yellow.png' })).toBeVisible();
  const exported = page.getByText(/long, up to about/);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(exported).toContainText('0:05 long');
  await expect(exported).toContainText('No watermark');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('switch', { name: 'Add default ending' }).click();
  await page.getByRole('button', { name: 'Ending text' }).click();
  await page.getByRole('textbox', { name: 'Ending text' }).fill('@asu.tech');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(exported).toContainText('0:08 long');
  await expect(exported).toContainText('Your ending is added');
});

test('clearing the cache keeps the project', async ({ page }) => {
  await page.getByLabel('New video').setInputFiles(media('flash.mp4'));
  const clip = page.getByRole('button', { name: 'Video clip: flash.mp4' });
  await expect(clip).toBeVisible();
  // The pictures along the clip are made once the app has been idle for a moment.
  await page.waitForTimeout(5000);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Clear cache' }).click();
  await page.getByRole('button', { name: /^Clear \d/ }).click();
  await expect(page.getByText('Cache cleared.')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.reload();
  await expect(clip).toBeVisible();
});

test('home is white and the editor is dark', async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await background()).toBe('rgb(255, 255, 255)');
  await page.getByLabel('New video').setInputFiles(media('yellow.png'));
  await expect(page.getByRole('button', { name: 'Image clip: yellow.png' })).toBeVisible();
  expect(await background()).toBe('rgb(26, 26, 26)');
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.getByLabel('New video')).toBeVisible();
  expect(await background()).toBe('rgb(255, 255, 255)');
});
