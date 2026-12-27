import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import { AutoCaptionsDialog } from './AutoCaptionsDialog.tsx';
import { ExportDialog } from './ExportDialog.tsx';
import { MediaDialog } from './MediaDialog.tsx';
import { SettingsDialog } from '../settings/SettingsDialog.tsx';
import { ShortcutsDialog } from './ShortcutsDialog.tsx';

export function Dialogs() {
  const dialog = useStore(ui, (state) => state.dialog);
  const close = () => ui.set({ dialog: null });
  if (dialog === 'export') return <ExportDialog onClose={close} />;
  if (dialog === 'autoCaptions') return <AutoCaptionsDialog onClose={close} />;
  if (dialog === 'media') return <MediaDialog onClose={close} />;
  if (dialog === 'settings') return <SettingsDialog onClose={close} />;
  if (dialog === 'shortcuts') return <ShortcutsDialog onClose={close} />;
  return null;
}
