import { useStore } from '../../store/createStore.ts';
import { preferences } from '../../store/preferences.ts';
import type { PreviewQuality } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Button, Row, Section, Segmented, Toggle } from '../ui/controls.tsx';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { displayName, safeGuides, previewQuality } = useStore(preferences, (state) => state);
  return (
    <Dialog title="Settings" onClose={onClose}>
      <Section title="Profile">
        <Row label="Your name">
          <input aria-label="Your name" value={displayName} maxLength={40} autoComplete="name" onChange={(event) => preferences.set({ displayName: event.target.value })} className="h-9 w-48 rounded-md bg-raised px-2.5 pointer-coarse:h-10" />
        </Row>
        <p className="text-sm text-dim">There is no account. Your name and projects are stored only in this browser, and clearing its site data deletes them. Back up projects from the All projects screen.</p>
      </Section>
      <Section title="Preview">
        <Row label="Quality">
          <Segmented<PreviewQuality> label="Preview quality" value={previewQuality} onChange={(value) => preferences.set({ previewQuality: value })} options={[{ value: 1, label: 'Full' }, { value: 0.5, label: 'Half' }, { value: 0.25, label: 'Quarter' }]} />
        </Row>
        <Toggle label="Show safe area guides" checked={safeGuides} onChange={(value) => preferences.set({ safeGuides: value })} />
      </Section>
      <Section title="Help">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => ui.set({ dialog: null, sheet: null, tour: true })}>Take the tour</Button>
          <Button onClick={() => ui.set({ dialog: 'shortcuts' })}>Keyboard shortcuts</Button>
        </div>
      </Section>
    </Dialog>
  );
}
