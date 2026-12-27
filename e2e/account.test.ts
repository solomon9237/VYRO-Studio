import { expect } from 'playwright/test';
import type { Page } from 'playwright/test';
import { test } from './helpers.ts';

const SERVER = 'https://accounts.test';
const PASSWORD = 'correct-horse';

/** Stands in for Supabase, answering as its documentation describes. */
async function pretendServer(page: Page, { confirmEmails = false, requireLogin = false, google = false } = {}) {
  const users = new Map<string, { password: string; name: string }>();
  let current = '';
  const seen: string[] = [];
  await page.route('**/account.json', (route) => route.fulfill({ json: { supabaseUrl: SERVER, supabaseKey: 'sb_publishable_test', requireLogin } }));
  await page.route(`${SERVER}/**`, async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const path = pathname.replace('/auth/v1/', '');
    const body = (request.postDataJSON() ?? {}) as { email?: string; password?: string; data?: { name: string }; refresh_token?: string };
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === 'settings') return route.fulfill({ json: { external: { google, email: true }, mailer_autoconfirm: !confirmEmails }, headers });
    if (path === 'authorize') {
      const back = searchParams.get('redirect_to')!;
      current = 'google@example.com';
      users.set(current, { password: '', name: 'Grace Bello' });
const address = `${back}#access_token=token&refresh_token=again&expires_in=3600&provider_token=x`;
      // A page that moves on by itself, because Safari's engine does not take a made-up redirect.
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(address)})</script>` });
    }
    seen.push(`${request.method()} ${path}`);
    const reply = (json: object, status = 200) => route.fulfill({ status, json, headers });
    const refuse = (error_code: string, status = 400) => reply({ code: status, error_code, msg: 'refused' }, status);
    const user = () => ({ id: '1', email: current, user_metadata: { name: users.get(current)?.name } });
    const session = () => reply({ access_token: 'token', refresh_token: 'again', expires_in: 3600, user: user() });
    if (path === 'signup') {
      if (users.has(body.email!)) return refuse('user_already_exists', 422);
      users.set(body.email!, { password: body.password!, name: body.data!.name });
      current = body.email!;
      return confirmEmails ? reply({ id: '1', email: current }) : session();
    }
    if (path === 'token' && searchParams.get('grant_type') === 'password') {
      if (users.get(body.email!)?.password !== body.password) return refuse('invalid_credentials');
      current = body.email!;
      return session();
    }
    if (path === 'token') return refuse('refresh_token_not_found');
    if (path === 'user' && request.method() === 'PUT') users.get(current)!.password = body.password!;
    if (path === 'user') return request.headers()['authorization'] === 'Bearer token' ? reply(user()) : refuse('bad_jwt', 403);
    return reply({});
  });
  return { users, seen };
}

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });

async function create(page: Page): Promise<void> {
  await page.goto('./');
  await fillNewAccount(page, true);
}

async function fillNewAccount(page: Page, viaTab: boolean): Promise<void> {
  if (viaTab) await tab(page, 'Me').click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Ada Obi');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
}

test('an account can be created, kept, left and entered again', async ({ page }) => {
  const { seen } = await pretendServer(page);
  await create(page);
  await expect(page.getByRole('heading', { name: 'Ada Obi' })).toBeVisible();
  // The password is sent to the server and kept nowhere in the browser.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(PASSWORD);

  await page.reload();
  await tab(page, 'Me').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(seen).toContain('POST logout');
  expect(await page.evaluate(() => localStorage.getItem('vyro.session'))).toBeNull();

  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong password');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('alert')).toContainText('not right');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Ada Obi' })).toBeVisible();
});

test('a new account waits for its email, and the link logs in', async ({ page }) => {
  await pretendServer(page, { confirmEmails: true });
  await create(page);
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.goto('about:blank');
  await page.goto('./#access_token=token&refresh_token=again&expires_in=3600&type=signup');
  await expect(page.getByRole('status')).toContainText('confirmed');
  expect(page.url()).not.toContain('token');
});

test('a reset link asks for a new password, and an old link says so', async ({ page }) => {
  const { users } = await pretendServer(page);
  await create(page);
  await expect(page.getByRole('heading', { name: 'Ada Obi' })).toBeVisible();
  await page.goto('about:blank');
  await page.goto('./#access_token=token&refresh_token=again&expires_in=3600&type=recovery');
  await page.getByLabel('New password').fill('another-horse');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('status')).toContainText('saved');
  expect(users.get('ada@example.com')?.password).toBe('another-horse');

  await page.getByRole('button', { name: 'Log out' }).click();
  await page.goto('about:blank');
  await page.goto('./#error=access_denied&error_code=otp_expired');
  await expect(page.getByRole('status')).toContainText('expired');
});

test('an ended login is dropped, but not because the connection is', async ({ page }) => {
  await pretendServer(page);
  await create(page);
  await expect(page.getByRole('heading', { name: 'Ada Obi' })).toBeVisible();
  const expire = () => page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('vyro.session')!) as object;
    localStorage.setItem('vyro.session', JSON.stringify({ ...session, expiresAt: 0 }));
  });
  await expire();
  await page.route(`${SERVER}/auth/v1/token**`, (route) => route.abort());
  await page.reload();
  await tab(page, 'Me').click();
  await expect(page.getByRole('heading', { name: 'Ada Obi' })).toBeVisible();
  await page.unroute(`${SERVER}/auth/v1/token**`);
  await page.reload();
  await tab(page, 'Me').click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('without a server set up, nothing about accounts is shown', async ({ page }) => {
  await page.route('**/account.json', (route) => route.fulfill({ json: { supabaseUrl: '', supabaseKey: '' } }));
  await page.goto('./');
  await tab(page, 'Me').click();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
});

test('when logging in is required, nothing else can be reached without it', async ({ page, context }) => {
  await pretendServer(page, { requireLogin: true });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByText('New video')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await fillNewAccount(page, false);
  await expect(page.getByText('New video').first()).toBeVisible();

  // Work in progress survives being logged out, and is there again after logging in.
  await page.getByRole('button', { name: /^All tools/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('button', { name: 'On an empty canvas' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Title', exact: true }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  const other = await context.newPage();
  await pretendServer(other, { requireLogin: true });
  await other.goto('./');
  await tab(other, 'Me').click();
  await other.getByRole('button', { name: 'Log out' }).click();
  await expect(other.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('button', { name: 'Text clip: Add a title' })).toBeVisible();
});

test('Google is the first thing shown, and leads into the app', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true, confirmEmails: true });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Welcome to VYRO Studio' })).toBeVisible();
  await expect(page.getByText('New video')).toHaveCount(0);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByText('New video').first()).toBeVisible();
  expect(page.url()).not.toContain('token');
  await tab(page, 'Me').click();
  await expect(page.getByRole('heading', { name: 'Grace Bello' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('New video').first()).toBeVisible();
});

test('cancelling at Google is explained', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.goto('./#error=access_denied&error_description=The+user+denied+access');
  await expect(page.getByRole('status')).toContainText('cancelled');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
});

test('nobody is locked out while no way of logging in is ready', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: false, confirmEmails: true });
  await page.goto('./');
  await expect(page.getByText('New video').first()).toBeVisible();
});

test('a phone that remembers login being off still shows it first', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.addInitScript(() => {
    localStorage.setItem('vyro.login-ways', '{"google":false,"instantEmail":false}');
    new MutationObserver(() => {
      if (document.body?.innerText.includes('New video')) document.documentElement.dataset.flashed = 'yes';
    }).observe(document, { childList: true, subtree: true });
  });
  // Slow enough for the home screen to flash past if it were shown while waiting.
  await page.route(`${SERVER}/auth/v1/settings`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fallback();
  });
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.flashed)).toBeUndefined();
});

test('login still comes first when the server does not answer', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.route(`${SERVER}/auth/v1/settings`, (route) => route.abort());
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByText('New video')).toHaveCount(0);
});

test('Log out is the last thing in Settings', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.goto('./');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await tab(page, 'Me').click();
  await page.getByRole('button', { name: 'Settings' }).click();
  const buttons = page.getByRole('dialog').getByRole('button');
  await expect(buttons.last()).toHaveText('Log out');
  await buttons.last().click();
  await expect(page.getByRole('heading', { name: 'Welcome to VYRO Studio' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome to VYRO Studio' })).toBeVisible();
  // Logging in again opens the home screen, not the settings that were left open.
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByLabel('New video')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a new account can be created from the first screen', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.goto('./');
  await page.getByRole('button', { name: 'Create new account' }).click();
  await page.getByLabel('Name').fill('Ada Obi');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('New video')).toBeVisible();
});

test('a poor connection does not open the app without a login', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Create new account' })).toBeVisible();
  await page.route('**/account.json', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('button', { name: 'Create new account' })).toBeVisible();
});

test('an old saved copy of the page is replaced by the new release, once', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByLabel('New video')).toBeVisible();
  test.skip((await page.locator('script[type="module"][src*="assets/index-"]').count()) === 0, 'Only a real build names its files by release.');
  let loads = 0;
  page.on('load', () => loads++);
  await page.route((url) => url.pathname.endsWith('/'), (route) => (route.request().resourceType() === 'document' ? route.continue() : route.fulfill({ contentType: 'text/html', body: '<script src="./assets/index-newer123.js"></script>' })));
  await page.goto('./');
  await expect.poll(() => loads).toBe(2);
  await page.waitForTimeout(1500);
  expect(loads).toBe(2);
  await expect(page.getByLabel('New video')).toBeVisible();
});

test('with a client ID, Google is asked directly and its note is checked', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.route('**/account.json', (route) => route.fulfill({ json: { supabaseUrl: SERVER, supabaseKey: 'sb_publishable_test', requireLogin: true, googleClientId: 'client-1' } }));
  let asked = new URLSearchParams();
  await page.route('https://accounts.google.com/**', (route) => {
    asked = new URL(route.request().url()).searchParams;
    const address = `${asked.get('redirect_uri')}#id_token=signed-note&state=${asked.get('state')}`;
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(address)})</script>` });
  });
  const sent: { nonce: string; id_token: string; provider: string }[] = [];
  await page.route(`${SERVER}/auth/v1/token?grant_type=id_token`, (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    sent.push(route.request().postDataJSON() as (typeof sent)[number]);
    return route.fulfill({ headers, json: { access_token: 'token', refresh_token: 'again', expires_in: 3600, user: { id: '1', email: 'grace@example.com', user_metadata: { full_name: 'Grace Bello' }, app_metadata: { providers: ['google'] } } } });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByLabel('New video')).toBeVisible();
  expect(asked.get('client_id')).toBe('client-1');
  expect(asked.get('redirect_uri')).toBe(new URL('./', page.url()).href);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ provider: 'google', id_token: 'signed-note' });
  // Google only ever sees the fingerprint of the secret that is given to Supabase.
  const print = await page.evaluate(async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join(''), sent[0]!.nonce);
  expect(asked.get('nonce')).toBe(print);
  expect(page.url()).not.toContain('signed-note');

  // The same address opened by someone who did not start a login here gets nowhere.
  await page.evaluate(() => localStorage.removeItem('vyro.session'));
  await page.goto('about:blank');
  await page.goto('./#id_token=signed-note&state=made-up');
  await expect(page.getByRole('status')).toContainText('try again');
  expect(sent).toHaveLength(1);
});

test('the privacy policy and terms can be read without logging in', async ({ page }) => {
  await pretendServer(page, { requireLogin: true, google: true });
  await page.goto('./');
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', './privacy.html');
  await expect(page.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', './terms.html');
});
