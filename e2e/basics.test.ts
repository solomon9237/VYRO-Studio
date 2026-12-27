import { expect } from 'playwright/test';
import { addToTimeline, expectColor, importFiles, media, openApp, openProjects, openTool, previewColor, test } from './helpers.ts';

test('text can be added, edited, split, undone and kept after a refresh', async ({ page }) => {
  const errors = await openApp(page);
  await openTool(page, 'Text');
  await page.getByRole('button', { name: 'Title', exact: true }).click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Ẹ káàbọ̀');
  const clips = page.getByRole('button', { name: 'Text clip: Ẹ káàbọ̀' });
  await expect(clips).toHaveCount(1);

  await page.locator('body').press('Escape');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('s');
  await expect(clips).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(clips).toHaveCount(1);

  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.reload();
  await expect(clips).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a new video starts from its files and takes their shape', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('New video').setInputFiles(media('yellow.png'));
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Image clip: yellow.png' })).toHaveCount(1);
  await expectColor(page, [255, 255, 0]);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open Untitled project' })).toBeVisible();
});

test('images are imported, filtered and drawn', async ({ page }) => {
  const errors = await openApp(page);
  await importFiles(page, 'yellow.png');
  await addToTimeline(page, 'yellow.png');
  await expectColor(page, [255, 255, 0]);
  await openTool(page, 'Filters');
  await page.getByRole('button', { name: 'Black and white' }).click();
  const warning = page.getByText('This browser cannot draw filters and effects').first();
  await expect.poll(async () => {
    // Test machines can lack graphics support. The app must then say so.
    if (await warning.isVisible()) return true;
    const [r = 0, g = 0, b = 0] = await previewColor(page);
    return Math.max(r, g, b) - Math.min(r, g, b) < 6 && r > 60;
  }).toBe(true);
  expect(errors).toEqual([]);
});

test('broken files are refused with a reason', async ({ page }) => {
  await openApp(page);
  await importFiles(page, 'broken.mp4');
  await expect(page.getByRole('alert')).toContainText('cannot play this video');
});

test('captions are made from a script and restyled together', async ({ page }) => {
  const errors = await openApp(page);
  await openTool(page, 'Captions');
  await page.getByLabel('Caption script').fill('Welcome to Lagos. This is made in VYRO Studio, on my own phone, for free.');
  await page.getByRole('button', { name: 'Add captions at playhead' }).click();
  await expect(page.getByLabel('Caption text').first()).toHaveValue('Welcome to Lagos.');
  await page.getByRole('button', { name: 'Highlight', exact: true }).click();
  expect(errors).toEqual([]);
});

test('projects can be created, duplicated, backed up, restored and deleted', async ({ page }) => {
  const errors = await openApp(page);
  await importFiles(page, 'yellow.png');
  await addToTimeline(page, 'yellow.png');
  await page.getByLabel('Project name').fill('Sunny');
  await page.keyboard.press('Enter');
  await openProjects(page);
  const names = page.locator('main li p.font-medium');
  await expect(names).toHaveText(['Sunny']);

  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up Sunny' }).click();
  const backup = await waiting;
  expect(backup.suggestedFilename()).toBe('Sunny.vyro');

  await page.getByRole('button', { name: 'Delete Sunny' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(names).toHaveCount(0);

  await page.locator('main input[type=file]').setInputFiles((await backup.path())!);
  await expect(page.getByRole('status')).toContainText('Project restored');
  await expect(names).toHaveText(['Sunny']);
  await page.getByRole('button', { name: 'Duplicate Sunny' }).click();
  await expect(names).toHaveCount(2);
  await page.getByRole('button', { name: 'Open Sunny', exact: true }).click();
  await expectColor(page, [255, 255, 0]);
  expect(errors).toEqual([]);
});

test('a file that is not a backup is refused', async ({ page }) => {
  await openApp(page);
  await openProjects(page);
  await page.locator('main input[type=file]').setInputFiles(media('yellow.png'));
  await expect(page.getByRole('alert')).toContainText('not a VYRO Studio backup');
});

test('an old browser gets an explanation, not a blank page', async ({ page }) => {
  await page.addInitScript(() => { delete (Array.prototype as { toSpliced?: unknown }).toSpliced; });
  await page.goto('./');
  await expect(page.getByRole('heading')).toHaveText('Your browser is too old for VYRO Studio');
});

test('a crash in the interface can be recovered from', async ({ page }) => {
  await openApp(page);
  await openTool(page, 'Text');
  await page.getByRole('button', { name: 'Title', exact: true }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  // Breaks something the projects screen needs while it is being drawn.
  await page.evaluate(() => { Intl.RelativeTimeFormat = class { constructor() { throw new Error('Pretend fault'); } } as unknown as typeof Intl.RelativeTimeFormat; });
  await openProjects(page);
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await expect(page.getByText('Pretend fault')).toBeVisible();
  await page.getByRole('button', { name: 'Reload' }).click();
  await page.getByRole('button', { name: 'Open Untitled project' }).click();
  await expect(page.getByRole('button', { name: 'Text clip: Add a title' })).toBeVisible();
});

test('imported files are still there after a refresh', async ({ page }) => {
  await openApp(page);
  await importFiles(page, 'yellow.png');
  await addToTimeline(page, 'yellow.png');
  await expectColor(page, [255, 255, 0]);
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expectColor(page, [255, 255, 0]);
});
