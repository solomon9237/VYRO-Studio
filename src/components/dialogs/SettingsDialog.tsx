import { account } from '../../account/account.ts';
import { showHome } from '../../storage/session.ts';
import { useStore } from '../../store/createStore.ts';
import { preferences } from '../../store/preferences.ts';
import type { PreviewQuality } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Button, Row, Section, Segmented, Toggle } from '../ui/controls.tsx';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { closeGaps, displayName, snapping, safeGuides, previewQuality } = useStore(preferences, (state) => state);
  const editing = useStore(ui, (state) => state.view === 'editor');
  const { status, user } = useStore(account, (state) => state);
  const hasAccounts = status === 'in' || status === 'out';
  return (
    <Dialog title="Settings" onClose={onClose}>
      <Section title="Profile">
        <Row label="Your name">
          <input aria-label="Your name" value={displayName} maxLength={40} autoComplete="name" onChange={(event) => preferences.set({ displayName: event.target.value })} className="h-9 w-48 rounded-md bg-raised px-2.5 pointer-coarse:h-10" />
        </Row>
        {hasAccounts && (
          <Row label={user ? user.email : 'Not logged in'}>
            <Button onClick={() => void showHome('account')}>{user ? 'Account' : 'Log in'}</Button>
          </Row>
        )}
        <p className="text-sm text-dim">Projects are stored only in this browser, and clearing its site data deletes them. Back them up from the Projects screen.</p>
      </Section>
      <Section title="Preview">
        <Row label="Quality">
          <Segmented<PreviewQuality> label="Preview quality" value={previewQuality} onChange={(value) => preferences.set({ previewQuality: value })} options={[{ value: 1, label: 'Full' }, { value: 0.5, label: 'Half' }, { value: 0.25, label: 'Quarter' }]} />
        </Row>
        <Toggle label="Show safe area guides" checked={safeGuides} onChange={(value) => preferences.set({ safeGuides: value })} />
      </Section>
      <Section title="Timeline">
        <Toggle label="Close gaps in the main video" checked={closeGaps} onChange={(value) => preferences.set({ closeGaps: value })} />
        <Toggle label="Snap clips together" checked={snapping} onChange={(value) => preferences.set({ snapping: value })} />
      </Section>
      <Section title="Help">
        <div className="flex flex-wrap gap-2">
          {editing && <Button onClick={() => ui.set({ dialog: null, sheet: null, tour: true })}>Take the tour</Button>}
          <Button onClick={() => ui.set({ dialog: 'shortcuts' })}>Keyboard shortcuts</Button>
        </div>
      </Section>
    </Dialog>
  );
}
