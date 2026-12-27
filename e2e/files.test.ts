import { expect, test } from 'playwright/test';

test.use({ serviceWorkers: 'allow' });

test('the app keeps its own files after the first visit, and still works', async ({ page }) => {
  await page.goto('./');
  test.skip((await page.locator('script[type="module"][src*="assets/index-"]').count()) === 0, 'Only a real build has files to keep.');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  const keptFiles = () => page.evaluate(async () => (await (await caches.open('vyro-files-1')).keys()).map(({ url }) => new URL(url).pathname));
  await expect.poll(async () => (await keptFiles()).some((path) => /assets\/index-.*\.js$/.test(path))).toBe(true);
  // The page and the account settings must never be kept, or updates would not arrive.
  expect((await keptFiles()).filter((path) => !path.includes('/assets/'))).toEqual([]);

  // Opened from the kept files, and drawn.
  await page.reload();
  await expect(page.getByText(/Continue with Google|New video/).first()).toBeVisible();
});
