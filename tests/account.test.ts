import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { isSecretKey, parseConfig } from '../src/account/config.ts';

const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replaceAll('=', '')}.y`;

test('accounts stay off until both values are filled in', () => {
  assert.equal(parseConfig({ supabaseUrl: '', supabaseKey: '' }), null);
  assert.equal(parseConfig(null), null);
  assert.equal(parseConfig({ supabaseUrl: 'http://a.co', supabaseKey: 'k' }), null);
  assert.deepEqual(parseConfig({ supabaseUrl: ' https://a.supabase.co/ ', supabaseKey: 'sb_publishable_1' }), { url: 'https://a.supabase.co', key: 'sb_publishable_1', requireLogin: false });
});

test('a Google client ID is optional', () => {
  const base = { supabaseUrl: 'https://a.supabase.co', supabaseKey: 'k' };
  assert.equal(parseConfig({ ...base, googleClientId: ' 1.apps.googleusercontent.com ' })?.googleClientId, '1.apps.googleusercontent.com');
  assert.equal(parseConfig({ ...base, googleClientId: '' })?.googleClientId, undefined);
});

test('secret keys are recognised and never published', async () => {
  assert.deepEqual(['sb_secret_1', jwt('service_role'), jwt('anon'), 'sb_publishable_1'].map(isSecretKey), [true, true, false, false]);
  const { supabaseKey } = JSON.parse(await readFile('public/account.json', 'utf8')) as { supabaseKey: string };
  assert.equal(isSecretKey(supabaseKey), false, 'public/account.json must hold the publishable key');
});
