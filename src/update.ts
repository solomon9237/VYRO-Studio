import { ui } from './store/ui.ts';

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

export function keepUpToDate(): void {
  void update();
  let left = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) left = Date.now();
    else if (left && Date.now() - left > LONG_AWAY_MS) void update();
  });
}
