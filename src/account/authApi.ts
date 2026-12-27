import type { AccountConfig } from './config.ts';
import { finishGoogle, startGoogle } from './google.ts';

export interface User {
  id: string;
  email: string;
  name: string;
  /** False for someone who only ever logs in with Google. */
  hasPassword: boolean;
}

/** Which ways of logging in are switched on in Supabase. */
export interface Ways {
  google: boolean;
  /** New accounts work at once, without a link in an email. */
  instantEmail: boolean;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Milliseconds since 1970. */
  expiresAt: number;
  user: User;
}

/** `rejected` means the server refused. Otherwise it could not be reached, and nothing is known. */
export class AuthError extends Error {
  readonly code: string;
  readonly rejected: boolean;
  constructor(code: string, message: string, rejected: boolean) {
    super(message);
    this.code = code;
    this.rejected = rejected;
  }
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email or password is not right. Check both and try again.',
  email_not_confirmed: 'Confirm your email first. Open the link we sent you, then log in.',
  user_already_exists: 'There is already an account with this email. Log in instead.',
  email_exists: 'There is already an account with this email. Log in instead.',
  weak_password: 'Choose a stronger password, with more characters or a mix of letters and numbers.',
  same_password: 'That is already your password. Choose a different one.',
  email_address_invalid: 'Check the email address. It does not look right.',
  email_address_not_authorized: 'We could not send an email to this address yet. Please try again later.',
  over_email_send_rate_limit: 'Too many emails were sent recently. Wait an hour, then try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  signup_disabled: 'New accounts are closed at the moment.',
  email_provider_disabled: 'Logging in with email is turned off at the moment.',
  access_denied: 'Logging in with Google was cancelled. Try again when you are ready.',
  otp_expired: 'That link has expired or was already used. Ask for a new one.',
};

export const messageFor = (code: string): string => MESSAGES[code] ?? 'That did not work. Please try again.';

interface RawUser {
  id: string;
  email?: string;
  user_metadata?: { name?: unknown; full_name?: unknown };
  app_metadata?: { providers?: unknown };
}

interface RawSession {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user: RawUser;
}

function toUser({ id, email = '', user_metadata: data, app_metadata: app }: RawUser): User {
  const name = [data?.name, data?.full_name].find((value) => typeof value === 'string' && value !== '');
  return { id, email, name: String(name ?? ''), hasPassword: !Array.isArray(app?.providers) || app.providers.includes('email') };
}

const toSession = (raw: RawSession): Session => ({
  accessToken: raw.access_token,
  refreshToken: raw.refresh_token,
  expiresAt: Date.now() + (raw.expires_in ?? 3600) * 1000,
  user: toUser(raw.user),
});

/** The parts of Supabase's login service this app uses. Passwords go straight to it and are never kept. */
export function authApi({ url, key, googleClientId }: AccountConfig) {
  async function send<T>(method: string, path: string, body?: object, token?: string): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${url}/auth/v1/${path}`, {
        method,
        headers: { apikey: key, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw new AuthError('unreachable', 'The account service could not be reached. Check your connection and try again.', false);
    }
    const data = (await response.json().catch(() => ({}))) as T & { error_code?: string };
    if (response.ok) return data;
    const code = data.error_code ?? (response.status === 429 ? 'over_request_rate_limit' : 'unknown');
    // A fault on the server says nothing about whether the login is good.
    throw new AuthError(code, messageFor(code), response.status < 500 && response.status !== 429);
  }

  /** Where links in emails lead. It must be allowed in Supabase's settings. */
  const home = () => `redirect_to=${encodeURIComponent(location.origin + location.pathname)}`;

  return {
    /** Open to anyone, as it only says which buttons to show. */
    ways: async (): Promise<Ways> => {
      const { external, mailer_autoconfirm: instant } = await send<{ external?: { google?: boolean }; mailer_autoconfirm?: boolean }>('GET', 'settings');
      return { google: external?.google === true, instantEmail: instant === true };
    },
    /** Google's own page asks for the password. It comes back here with the login after the # in the address. */
    googleAddress: async (): Promise<string> => (googleClientId ? startGoogle(googleClientId) : `${url}/auth/v1/authorize?provider=google&${home()}`),
    /** For a login that came straight from Google. */
    logInWithIdToken: async (idToken: string, state: string): Promise<Session> => {
      const nonce = finishGoogle(state);
      if (!nonce) throw new AuthError('stale', 'That login took too long or was started somewhere else. Please try again.', true);
      return toSession(await send('POST', 'token?grant_type=id_token', { provider: 'google', id_token: idToken, nonce }));
    },
    logIn: async (email: string, password: string): Promise<Session> =>
      toSession(await send('POST', 'token?grant_type=password', { email, password })),
    /** Null when the email has to be confirmed before logging in. */
    create: async (name: string, email: string, password: string): Promise<Session | null> => {
      const result = await send<Partial<RawSession>>('POST', `signup?${home()}`, { email, password, data: { name } });
      return result.access_token ? toSession(result as RawSession) : null;
    },
    refresh: async (refreshToken: string): Promise<Session> =>
      toSession(await send('POST', 'token?grant_type=refresh_token', { refresh_token: refreshToken })),
    userOf: async (token: string): Promise<User> => toUser(await send('GET', 'user', undefined, token)),
    setPassword: (token: string, password: string) => send('PUT', 'user', { password }, token),
    sendReset: (email: string) => send('POST', `recover?${home()}`, { email }),
    resendConfirmation: (email: string) => send('POST', `resend?${home()}`, { type: 'signup', email }),
    logOut: (token: string) => send('POST', 'logout?scope=local', undefined, token),
  };
}
