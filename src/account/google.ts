/**
 * Logging in at Google without going through Supabase's address, so that Google names this
 * site. Google signs a note saying who the person is, and Supabase checks that note.
 */
const KEY = 'vyro.google-login';
const LONGEST_MS = 15 * 60_000;

interface Started { nonce: string; state: string; at: number }

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const random = (): string => hex(crypto.getRandomValues(new Uint8Array(32)));

/** Remembers a secret and gives the address to go to. Google only sees the secret's fingerprint. */
export async function startGoogle(clientId: string): Promise<string> {
  const started: Started = { nonce: random(), state: random(), at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(started));
  const nonce = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(started.nonce))));
  const query = new URLSearchParams({
    client_id: clientId,
    // Has to match an address listed in Google exactly.
    redirect_uri: new URL('./', location.href).href.split(/[?#]/)[0]!,
    response_type: 'id_token',
    scope: 'openid email profile',
    nonce,
    state: started.state,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
}

/** The secret, if this is the login that was started here. It works once. */
export function finishGoogle(state: string): string | null {
  try {
    const started = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Started | null;
    localStorage.removeItem(KEY);
    return started && started.state === state && Date.now() - started.at < LONGEST_MS ? started.nonce : null;
  } catch {
    return null;
  }
}
