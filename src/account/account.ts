import { createStore } from '../store/createStore.ts';
import { preferences } from '../store/preferences.ts';
import { ui } from '../store/ui.ts';
import { authApi, AuthError, messageFor } from './authApi.ts';
import type { Session, User, Ways } from './authApi.ts';
import { parseConfig } from './config.ts';

interface AccountState {
  /** `off` means accounts are not set up, and nothing about them is shown. */
  status: 'checking' | 'off' | 'out' | 'in';
  /** The app cannot be used without logging in. */
  required: boolean;
  ways: Ways;
  user: User | null;
  /** The user came from a password reset email and must choose a new one. */
  recovering: boolean;
  /** Something to say on the account screen, such as why a link did not work. */
  notice: string;
}

const NONE: Ways = { google: false, instantEmail: false };
/** Assumed until Supabase answers, so that the login screen comes at once and a slow connection never opens the app without one. */
const ASSUMED: Ways = { google: true, instantEmail: false };
export const account = createStore<AccountState>({ status: 'checking', required: false, ways: NONE, user: null, recovering: false, notice: '' });

const KEY = 'vyro.session';
const WAYS_KEY = 'vyro.login-ways';
const CONFIG_KEY = 'vyro.account-config';
const EARLY_MS = 60_000;
const WAIT_MS = 5000;
const CONFIG_WAIT_MS = 20_000;

let api: ReturnType<typeof authApi> | null = null;
let session: Session | null = null;

function connected(): ReturnType<typeof authApi> {
  if (!api) throw new Error('Accounts are not available right now.');
  return api;
}

function stored(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
    return value && typeof value.accessToken === 'string' && typeof value.refreshToken === 'string' && value.user ? value : null;
  } catch {
    return null;
  }
}

/** Shows this login, or none, and keeps it for the next visit. */
function use(next: Session | null, extra: Partial<AccountState> = {}): void {
  const before = account.get().user;
  session = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked. The login then lasts until the page closes.
  }
  const { displayName } = preferences.get();
  if (next?.user.name && !displayName) preferences.set({ displayName: next.user.name });
  if (!next && before && displayName === before.name) preferences.set({ displayName: '' });
  account.set({ status: next ? 'in' : 'out', user: next?.user ?? null, recovering: false, notice: '', ...extra });
}

/** A token that still works, renewed if it is about to run out. */
async function token(): Promise<string> {
  if (!session) throw new Error('Log in again to do this.');
  if (session.expiresAt - EARLY_MS < Date.now()) {
    const { recovering } = account.get();
    use(await connected().refresh(session.refreshToken), { recovering });
  }
  return session.accessToken;
}

/** What Supabase said last time, so that a returning visitor does not wait for it. */
function knownWays(): Ways | null {
  try {
    const value = JSON.parse(localStorage.getItem(WAYS_KEY) ?? 'null') as Partial<Ways> | null;
    return value ? { google: value.google === true, instantEmail: value.instantEmail === true } : null;
  } catch {
    return null;
  }
}

/** Login is only demanded while there is a way for anyone to get through it. */
const gate = (requireLogin: boolean, ways: Ways): Pick<AccountState, 'ways' | 'required'> =>
  ({ ways, required: requireLogin && (ways.google || ways.instantEmail) });

async function askWays(): Promise<Ways | null> {
  const late = new Promise<null>((resolve) => setTimeout(resolve, WAIT_MS, null));
  const ways = await Promise.race([connected().ways().catch(() => null), late]);
  try {
    if (ways) localStorage.setItem(WAYS_KEY, JSON.stringify(ways));
  } catch {
    // Asked again next time.
  }
  return ways;
}

export async function logInWithGoogle(): Promise<void> {
  location.assign(await connected().googleAddress());
}

export async function logIn(email: string, password: string): Promise<void> {
  use(await connected().logIn(email.trim(), password));
}

/** False when an email has to be confirmed first. */
export async function createAccount(name: string, email: string, password: string): Promise<boolean> {
  const created = await connected().create(name.trim(), email.trim(), password);
  if (created) use(created);
  return created !== null;
}

export const sendReset = async (email: string): Promise<void> => void (await connected().sendReset(email.trim()));
export const resendConfirmation = async (email: string): Promise<void> => void (await connected().resendConfirmation(email.trim()));

export async function setPassword(password: string): Promise<void> {
  await connected().setPassword(await token(), password);
  account.set({ recovering: false, notice: 'Your new password is saved.' });
}

/** Always logs out on this device, even without a connection. */
export async function logOut(): Promise<void> {
  const last = session?.accessToken;
  use(null);
  if (last) await api?.logOut(last).catch(() => undefined);
}

/** Links in emails come back with the login, or the reason it failed, after the # in the address. */
async function readLink(): Promise<boolean> {
  const params = new URLSearchParams(location.hash.slice(1));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const idToken = params.get('id_token');
  const error = params.get('error_code') ?? params.get('error');
  if (!accessToken && !idToken && !error) return false;
  // Kept out of the address bar and history, because it is as good as a password.
  history.replaceState(null, '', location.pathname + location.search);
  if (idToken) {
    use(await connected().logInWithIdToken(idToken, params.get('state') ?? ''));
    return true;
  }
  const type = params.get('type');
  // Google sends no type. Its users carry on to the app, and people from an email see what it did.
  if (type || !accessToken) ui.set({ view: 'home', homeTab: 'me' });
  if (!accessToken || !refreshToken) {
    account.set({ notice: messageFor(error ?? '') });
    return false;
  }
  const user = await connected().userOf(accessToken);
  const recovering = type === 'recovery';
  use(
    { accessToken, refreshToken, expiresAt: Date.now() + Number(params.get('expires_in') ?? 3600) * 1000, user },
    { recovering, notice: type === 'signup' ? 'Your email is confirmed and you are logged in.' : '' },
  );
  return true;
}

/** Asks for `account.json` and keeps it for the next visit. */
async function fetchConfig(): Promise<unknown> {
  const response = await fetch('./account.json', { cache: 'no-cache', signal: AbortSignal.timeout(CONFIG_WAIT_MS) });
  const value: unknown = response.ok ? await response.json() : null;
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(value));
  } catch {
    // Asked again next time.
  }
  return value;
}

/** The settings from the last visit, so that opening the app does not wait for the network. Changes count from the next one. */
async function readConfig(): Promise<unknown> {
  let saved: unknown = null;
  try {
    saved = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null');
  } catch {
    // Storage can be blocked.
  }
  const fresh = fetchConfig().catch(() => null);
  return parseConfig(saved) ? saved : fresh;
}

export async function startAccount(): Promise<void> {
  const config = parseConfig(await readConfig());
  // Without a server nobody could log in, so the app stays open to everyone.
  if (!config) return account.set({ status: 'off' });
  api = authApi(config);
  session = stored();
  const returning = /(access|id)_token=/.test(location.hash);
  const known = knownWays();
  const answer = askWays();
  // "No way in" may be out of date, and believing it would show the app before the login screen.
  const usable = known && (known.google || known.instantEmail || !config.requireLogin) ? known : null;
  account.set(gate(config.requireLogin, usable ?? (config.requireLogin ? ASSUMED : NONE)));
  if (session) account.set({ status: 'in', user: session.user });
  void answer.then((ways) => ways && account.set(gate(config.requireLogin, ways)));
  // Someone on the way back from Google is about to be logged in, so the login screen would only flash past.
  if (!session && !returning) account.set({ status: 'out' });

  // Logging in or out in one tab does the same in the others.
  addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    session = stored();
    account.set({ status: session ? 'in' : 'out', user: session?.user ?? null, recovering: false });
  });

  try {
    if (!(await readLink()) && session) await token();
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    // Without a connection the login is kept, and checked again next time.
    if (error.rejected || !session) use(null, { notice: returning ? error.message : 'You were logged out. Log in again to continue.' });
  }
}
