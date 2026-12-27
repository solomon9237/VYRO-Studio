import { ChevronRight, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { account, logOut } from '../../account/account.ts';
import { cacheSize, clearCache } from '../../storage/cache.ts';
import { showHome } from '../../storage/session.ts';
import { useStore } from '../../store/createStore.ts';
import { preferences } from '../../store/preferences.ts';
import type { PreviewQuality } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import { VERSION } from '../../version.ts';
import { formatBytes } from '../home/formatBytes.ts';
import { Button, Segmented, Toggle } from '../ui/controls.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { HelpPage, InstallPage, TermsPage, TrustPage } from './pages.tsx';

type Page = 'ending' | 'install' | 'help' | 'trust' | 'terms' | 'cache';

const TITLES: Record<Page, string> = {
  ending: 'Ending text', install: 'Add to Home Screen', help: 'Help Center', trust: 'Trust Center', terms: 'Terms and Policies', cache: 'Clear cache',
};

const ROW = 'flex min-h-14 w-full items-center justify-between gap-4 px-5 text-left';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b-8 border-raised pt-4 pb-2 last:border-0">
      <h3 className="px-5 pb-1 text-lg font-medium">{title}</h3>
      {children}
    </section>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className={ROW}><span>{label}</span><span className="min-w-0 truncate text-dim">{children}</span></div>;

function Link({ label, value, onClick }: { label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`${ROW} hover:bg-raised active:bg-raised`}>
      <span className="shrink-0">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-dim"><span className="truncate">{value}</span><ChevronRight size={19} aria-hidden className="shrink-0" /></span>
    </button>
  );
}

const Switch = (props: { label: string; checked: boolean; onChange: (value: boolean) => void }) => (
  <div className="flex min-h-14 flex-col justify-center px-5 [&_label]:text-base [&_label]:text-ink"><Toggle {...props} /></div>
);

function EndingPage() {
  const text = useStore(preferences, (state) => state.endingText);
  return (
    <div className="space-y-3 px-5 pt-2">
      <input aria-label="Ending text" value={text} maxLength={60} onChange={(event) => preferences.set({ endingText: event.target.value })} className="h-12 w-full rounded-lg border border-line bg-raised px-3.5" />
      <p className="text-sm leading-relaxed text-dim">Shown under the VYRO logo for two and a half seconds after your video. Your name or @handle works well. Leave it empty to show only the logo.</p>
    </div>
  );
}

function CachePage({ size, onCleared }: { size: { model: number; drawings: number }; onCleared: () => void }) {
  const [state, setState] = useState<'ready' | 'busy' | 'done' | 'failed'>('ready');
  const total = size.model + size.drawings;
  const clear = async () => {
    setState('busy');
    try {
      await clearCache();
      setState('done');
      onCleared();
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="space-y-4 px-5 pt-2 text-sm leading-relaxed">
      <p>Your projects, videos and photos are not touched.</p>
      <ul className="space-y-1 text-dim">
        <li>Speech model for Auto captions: {size.model > 0 ? formatBytes(size.model) : 'none'}</li>
        <li>Pictures and sound waves on the timeline: {size.drawings > 0 ? formatBytes(size.drawings) : 'none'}</li>
      </ul>
      {size.model > 0 && <p className="text-dim">The speech model will have to be downloaded again the next time you use Auto captions.</p>}
      {state === 'done' ? <p role="status">Cache cleared.</p> : <Button primary disabled={total === 0 || state === 'busy'} onClick={() => void clear()}>{total === 0 ? 'Nothing to clear' : `Clear ${formatBytes(total)}`}</Button>}
      {state === 'failed' && <p role="alert" className="text-danger">The cache could not be cleared. Close other VYRO Studio tabs and try again.</p>}
    </div>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { closeGaps, displayName, ending, endingText, snapping, safeGuides, previewQuality } = useStore(preferences, (state) => state);
  const editing = useStore(ui, (state) => state.view === 'editor');
  const { status, user } = useStore(account, (state) => state);
  const [page, setPage] = useState<Page | null>(null);
  const [size, setSize] = useState({ model: 0, drawings: 0 });
  const measure = () => void cacheSize().then(setSize);
  useEffect(measure, []);

  const pages: Record<Page, ReactNode> = {
    ending: <EndingPage />, install: <InstallPage />, help: <HelpPage />, trust: <TrustPage />, terms: <TermsPage />, cache: <CachePage size={size} onCleared={measure} />,
  };
  return (
    <Dialog page title={page ? TITLES[page] : 'Settings'} onClose={onClose} onBack={page ? () => setPage(null) : undefined}>
      {page ? pages[page] : (
        <>
          <Group title="Preferences">
            <label className={ROW}>
              <span className="shrink-0">Your name</span>
              <input value={displayName} maxLength={40} autoComplete="name" placeholder="Add your name" onChange={(event) => preferences.set({ displayName: event.target.value })} className="h-10 min-w-0 flex-1 rounded-md bg-transparent px-1 text-right text-dim placeholder:text-dim/60 focus:text-ink" />
            </label>
            {(status === 'in' || status === 'out') && <Link label="Account" value={user ? user.email : 'Log in'} onClick={() => void showHome('me')} />}
            <Fact label="App language">English</Fact>
            <Switch label="Add default ending" checked={ending} onChange={(value) => preferences.set({ ending: value })} />
            {ending && <Link label="Ending text" value={endingText.trim() || 'Logo only'} onClick={() => setPage('ending')} />}
            <Link label="Add to Home Screen" onClick={() => setPage('install')} />
          </Group>
          <Group title="Editing">
            <Switch label="Close gaps in the main video" checked={closeGaps} onChange={(value) => preferences.set({ closeGaps: value })} />
            <Switch label="Snap clips together" checked={snapping} onChange={(value) => preferences.set({ snapping: value })} />
            <Switch label="Show safe area guides" checked={safeGuides} onChange={(value) => preferences.set({ safeGuides: value })} />
            <div className="space-y-2 px-5 py-3">
              <p>Preview quality</p>
              <Segmented<PreviewQuality> label="Preview quality" value={previewQuality} onChange={(value) => preferences.set({ previewQuality: value })} options={[{ value: 1, label: 'Full' }, { value: 0.5, label: 'Half' }, { value: 0.25, label: 'Quarter' }]} />
            </div>
          </Group>
          <Group title="Feedback & about">
            <Link label="Help Center" onClick={() => setPage('help')} />
            {editing && <Link label="Take the tour" onClick={() => ui.set({ dialog: null, sheet: null, tour: true })} />}
            <Link label="Keyboard shortcuts" onClick={() => ui.set({ dialog: 'shortcuts' })} />
            <Link label="Trust Center" onClick={() => setPage('trust')} />
            <Link label="Terms and Policies" onClick={() => setPage('terms')} />
            <Link label="Clear cache" value={formatBytes(size.model + size.drawings)} onClick={() => setPage('cache')} />
            <Fact label="Version">{VERSION}</Fact>
          </Group>
          {status === 'in' && (
            // Home first, so that an open project is saved before the login screen takes over.
            <button type="button" onClick={() => void showHome().then(logOut)} className={`${ROW} my-2 justify-start text-danger hover:bg-raised active:bg-raised`}>
              <LogOut size={19} aria-hidden />Log out
            </button>
          )}
        </>
      )}
    </Dialog>
  );
}
