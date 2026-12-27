import { ui } from './store/ui.ts';
import type { HomeTab } from './store/ui.ts';

const TAB_KEY = 'vyro-tab';
const DONE_KEY = 'vyro-updated-to';
const LONG_AWAY_MS = 10 * 60_000;

/** The app file a page loads. Its name changes with every release. */
export const appFile = (html: string): string | null => /assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;

/** Reloads once if a newer release is out. Browsers may otherwise keep showing a saved copy of the page. */
async function update(): Promise<void> {
  const current = appFile(document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '');
  // The address may be carrying a login back from Google or an email.
  if (!current || location.hash) return;
  const response = await fetch(location.pathname + location.search, { cache: 'no-cache' }).catch(() => null);
  const latest = response?.ok ? appFile(await response.text().catch(() => '')) : null;
  if (!latest || latest === current) return;
  // Never while someone is working or typing.
  const { view, dialog, homeSheet } = ui.get();
  if (view === 'editor' || dialog || homeSheet || document.activeElement instanceof HTMLInputElement) return;
  try {
    if (sessionStorage.getItem(DONE_KEY) === latest) return;
    sessionStorage.setItem(DONE_KEY, latest);
  } catch {
    // Without storage there is no way to be sure that this would not go on for ever.
    return;
  }
  location.reload();
}

/** Loads the newest version of the site again and stays on the same tab. False without a connection, which would leave a blank page. */
export async function refresh(): Promise<boolean> {
  const response = await fetch(location.pathname + location.search, { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!response?.ok) return false;
  try {
    sessionStorage.setItem(TAB_KEY, ui.get().homeTab);
  } catch {
    // It opens on the first tab then.
  }
  location.reload();
  return true;
}

export function keepUpToDate(): void {
  try {
    const tab = sessionStorage.getItem(TAB_KEY) as HomeTab | null;
    sessionStorage.removeItem(TAB_KEY);
    if (tab) ui.set({ homeTab: tab });
  } catch {
    // Storage can be blocked.
  }
  void update();
  let left = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) left = Date.now();
    else if (left && Date.now() - left > LONG_AWAY_MS) void update();
  });
}
