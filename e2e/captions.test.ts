import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { media } from './helpers.ts';

/** Answers like the real speech worker, without the download. */
const STAND_IN = `
  const say = (words) => words.split(' ').map((text, i) => ({ text, from: 0.2 + i * 0.35, to: 0.5 + i * 0.35 }));
  onmessage = ({ data }) => {
    if (data.type === 'load') {
      postMessage({ type: 'loading', loaded: 40e6, total: 80e6 });
      setTimeout(() => postMessage({ type: 'ready' }), 300);
    } else setTimeout(() => postMessage({ type: 'heard', id: data.id, words: say('Welcome to my channel. Today we cook ' + data.language) }), 300);
  };`;

const start = (page: Page, file: string) => page.getByLabel('Auto captions', { exact: true }).setInputFiles(media(file));
const captions = (page: Page) => page.getByLabel('Caption text');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vyro.preferences', JSON.stringify({ tourSeen: true })));
});

test('speech is written as captions, which can be undone and written again', async ({ page }) => {
  await page.route(/captionWorker/, (route) => route.fulfill({ contentType: 'text/javascript', body: STAND_IN }));
  await page.goto('./');
  await start(page, 'speech.mp4');
  await page.getByLabel('Language spoken').selectOption('Yoruba');
  await expect(page.getByText('expect many mistakes')).toBeVisible();
  await page.getByRole('button', { name: 'Write captions' }).click();
  await expect(page.getByRole('progressbar', { name: 'Caption progress' })).toBeVisible();
  await expect(captions(page).nth(0)).toHaveValue('Welcome to my channel.');
  await expect(captions(page).nth(1)).toHaveValue('Today we cook yo');
  // The voice begins two seconds in, and so do the captions.
  await expect(page.getByRole('button', { name: 'Go to caption at 0:02' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Auto captions' }).click();
  await expect(page.getByText('replaces the 2 captions')).toBeVisible();
  await page.getByRole('button', { name: 'Write captions' }).click();
  await expect(captions(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(captions(page)).toHaveCount(0);
});

test('captions can be cancelled, and a failed download is explained', async ({ page }) => {
  await page.route(/captionWorker/, (route) => route.fulfill({ contentType: 'text/javascript', body: `onmessage = () => { if (!self.quiet) setTimeout(() => postMessage({ type: 'failed', reason: 'TypeError: Failed to fetch' }), 1500); };` }));
  await page.goto('./');
  await start(page, 'speech.mp4');
  await page.getByRole('button', { name: 'Write captions' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Write captions' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Write captions' }).click();
  await expect(page.getByRole('alert')).toContainText('could not be downloaded');
});

test('silence is reported instead of invented words', async ({ page }) => {
  await page.goto('./');
  await start(page, 'flash.mp4');
  const button = page.getByRole('button', { name: 'Write captions' });
  const none = page.getByText('Add a video with sound');
  await expect(button.or(none)).toBeVisible();
  if (await button.isVisible()) {
    await button.click();
    await expect(page.getByRole('alert')).toContainText('No speech was heard');
  }
});

test('the real speech model understands a spoken clip', async ({ page, browserName }) => {
  test.skip(!process.env.CI, 'Needs to download the model');
  test.setTimeout(300_000);
  const reachable = await page.request.get('https://huggingface.co/onnx-community/whisper-tiny_timestamped/resolve/main/config.json').then((response) => response.ok(), () => false);
  test.skip(!reachable, 'The model host cannot be reached');
  const downloaded = new Map<string, number>();
  page.on('response', (response) => {
    const size = Number(response.headers()['content-length'] ?? 0);
    if (size > 1e6) downloaded.set(response.url().split('/').at(-1)!.split('?')[0]!, size);
  });
  const messages: string[] = [];
  page.on('console', (message) => messages.push(message.text()));
  await page.goto('./');
  // Safari's engine gets the smaller model and plain sound, so between them everything is tried.
  const isSafari = browserName === 'webkit';
  await start(page, isSafari ? 'speech.wav' : 'speech.mp4');
  if (isSafari) await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Write captions' }).click();
  const began = Date.now();
  await expect(captions(page).first().or(page.getByRole('alert'))).toBeVisible({ timeout: 280_000 });
  expect(await page.getByRole('alert').allTextContents(), messages.join('\n')).toEqual([]);
  const text = (await captions(page).evaluateAll((boxes) => boxes.map((box) => (box as HTMLTextAreaElement).value))).join(' | ');
  const times = await page.getByRole('button', { name: /^Go to caption at/ }).allTextContents();
  test.info().annotations.push({ type: 'result', description: text });
  console.log(`::notice title=Real speech model in ${browserName}::${Math.round((Date.now() - began) / 1000)} s. ${text} at ${times.join(' ')}. Downloads: ${[...downloaded].map(([name, size]) => `${name} ${(size / 1e6).toFixed(1)} MB`).join(', ')}`);
  expect(text.toLowerCase()).toContain('welcome to my channel');
  expect(text.toLowerCase()).toContain('rice');
  expect(times[0]).toBe(isSafari ? '0:00' : '0:02');
});
