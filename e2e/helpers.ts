import { expect, test as base } from 'playwright/test';
import type { Page } from 'playwright/test';

/** Every test runs without accounts unless it sets up its own, so the real login service is never touched. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route('**/account.json', (route) => route.fulfill({ json: {} }));
    await use(context);
  },
});

export const media = (name: string): string => `e2e/media/${name}`;

/** Opens an empty vertical project on a clean device and fails the test on any unexpected error. */
export async function openApp(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await page.getByRole('button', { name: /^All tools/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('button', { name: 'On an empty canvas' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  // Phones open the text tools over the timeline. Computers show them at the side.
  const close = page.getByRole('button', { name: 'Close', exact: true });
  if (await close.count()) await close.click();
  else await openTool(page, 'Media');
  return errors;
}

export const openTool = (page: Page, name: string): Promise<void> =>
  page.getByRole('navigation', { name: 'Editing tools' }).getByRole('button', { name, exact: true }).click();

export async function importFiles(page: Page, ...names: string[]): Promise<void> {
  await page.getByRole('complementary', { name: 'Tool options' }).locator('input[type=file]').setInputFiles(names.map(media));
}

export async function openProjects(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
}

export const addToTimeline = (page: Page, name: string): Promise<void> =>
  page.getByRole('button', { name: `Add ${name} to timeline` }).click();

/** Red, green and blue at a point of the preview, from 0 to 1 across and down. */
export function previewColor(page: Page, x = 0.5, y = 0.5): Promise<number[]> {
  return page.getByRole('img', { name: 'Video preview' }).evaluate(
    (canvas, [px, py]) => {
      const { width, height } = canvas as HTMLCanvasElement;
      const data = (canvas as HTMLCanvasElement).getContext('2d')!.getImageData(Math.floor(width * px), Math.floor(height * py), 1, 1).data;
      return [data[0]!, data[1]!, data[2]!];
    },
    [x, y] as const,
  );
}

export async function expectColor(page: Page, color: [number, number, number], x?: number, y?: number): Promise<void> {
  await expect
    .poll(async () => (await previewColor(page, x, y)).every((value, i) => Math.abs(value - color[i]!) < 45), { message: `preview should be ${color}` })
    .toBe(true);
}
