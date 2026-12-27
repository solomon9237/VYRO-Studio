/** Where accounts are kept. Read from `public/account.json`, which holds only values that are safe to publish. */
export interface AccountConfig {
  url: string;
  key: string;
  /** Nothing but the login screen is shown until someone logs in. */
  requireLogin: boolean;
  /** Lets the app speak to Google itself, so that Google names this site instead of Supabase. */
  googleClientId?: string;
}

/** True for keys that give full control of the database and must never reach a browser. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  try {
    const payload = key.split('.')[1];
    if (!payload) return false;
    const { role } = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/'))) as { role?: string };
    return role === 'service_role';
  } catch {
    return false;
  }
}

/** Null when accounts are not set up. The app then works without them. */
export function parseConfig(value: unknown): AccountConfig | null {
  const { supabaseUrl: url, supabaseKey: key, requireLogin, googleClientId } = (value ?? {}) as Record<string, unknown>;
  if (typeof url !== 'string' || typeof key !== 'string' || !url.trim() || !key.trim()) return null;
  if (isSecretKey(key.trim())) {
    console.error('account.json holds a secret key. Use the publishable key, and replace the secret one in Supabase.');
    return null;
  }
  if (!url.trim().startsWith('https://')) return null;
  return { url: url.trim().replace(/\/+$/, ''), key: key.trim(), requireLogin: requireLogin === true, ...(typeof googleClientId === 'string' && googleClientId.trim() && { googleClientId: googleClientId.trim() }) };
}
