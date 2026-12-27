import { expect } from 'playwright/test';
import type { Page } from 'playwright/test';
import { expectColor, media, test } from './helpers.ts';

/**
 * Makes Chrome behave like an iPhone that saves data: a video says how long it is, but
 * gives no picture until it has been played. `stuck` videos never open in the player at all,
 * as happens when a phone runs out of decoders.
 */
async function likeAnIphone(page: Page, { stuck = 0, refusePlay = false } = {}): Promise<void> {
  await page.addInitScript(({ stuck, refusePlay }) => {
    const media = HTMLMediaElement.prototype;
    const played = new WeakSet<object>();
    const dead = new WeakSet<object>();
    let left = stuck;
    const real = Object.getOwnPropertyDescriptor(media, 'readyState')!;
    const src = Object.getOwnPropertyDescriptor(media, 'src')!;
    Object.defineProperty(media, 'src', { ...src, set(this: HTMLMediaElement, value: string) {
      if (left > 0) { left -= 1; dead.add(this); }
      src.set!.call(this, value);
    } });
    Object.defineProperty(media, 'readyState', { ...real, get(this: HTMLMediaElement) {
      if (dead.has(this)) return 0;
      const state = real.get!.call(this) as number;
      return this instanceof HTMLVideoElement && !played.has(this) ? Math.min(1, state) : state;
    } });
    const listen = media.addEventListener;
    media.addEventListener = function (this: HTMLMediaElement, type: string, run: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
      const call = (event: Event) => (typeof run === 'function' ? run.call(this, event) : run.handleEvent(event));
      listen.call(this, type, (event: Event) => {
        if (dead.has(this)) return;
        if (this instanceof HTMLVideoElement && !played.has(this) && ['loadeddata', 'canplay', 'timeupdate'].includes(type)) return;
        call(event);
      }, options);
    } as typeof media.addEventListener;
    const play = media.play;
    media.play = async function (this: HTMLMediaElement) {
      if (refusePlay) throw new DOMException('Low Power Mode', 'NotAllowedError');
      await play.call(this);
      played.add(this);
      this.dispatchEvent(new Event('loadeddata'));
    };
  }, { stuck, refusePlay });
}

const clip = (page: Page, name: string) => page.getByRole('button', { name: `Video clip: ${name}` });

test('videos that hold back their picture are opened, shown and drawn on the timeline', async ({ page }) => {
  await likeAnIphone(page);
  await page.goto('./');
  const from = Date.now();
  await page.getByLabel('New video').setInputFiles([media('blue.mp4'), media('flash.mp4')]);
  await expect(clip(page, 'blue.mp4')).toBeVisible();
  await expect(clip(page, 'flash.mp4')).toBeVisible();
  expect(Date.now() - from).toBeLessThan(9000);
  await expect(page.getByRole('alert')).toHaveCount(0);
  // The preview shows a picture without anyone pressing Play.
  await expectColor(page, [32, 96, 224]);
});

test('a video is accepted even when the phone will not show its picture', async ({ page }) => {
  await likeAnIphone(page, { refusePlay: true });
  await page.goto('./');
  await page.getByLabel('New video').setInputFiles(media('flash.mp4'));
  await expect(clip(page, 'flash.mp4')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a phone that is out of decoders still accepts the video', async ({ page }) => {
  test.setTimeout(60_000);
  // Both tries fail, so the length and shape come from the file itself.
  await likeAnIphone(page, { stuck: 2 });
  await page.goto('./');
  await page.getByLabel('New video').setInputFiles(media('flash.mp4'));
  await expect(clip(page, 'flash.mp4')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a file that really is broken is still refused', async ({ page }) => {
  await likeAnIphone(page);
  await page.goto('./');
  await page.getByLabel('New video').setInputFiles([media('broken.mp4'), media('yellow.png')]);
  await expect(page.getByRole('alert')).toContainText('cannot play this video');
});
