import { lazy, Suspense } from 'react';
import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import type { DialogId } from '../../store/ui.ts';

const LOAD = {
  export: () => import('./ExportDialog.tsx').then((file) => ({ default: file.ExportDialog })),
  autoCaptions: () => import('./AutoCaptionsDialog.tsx').then((file) => ({ default: file.AutoCaptionsDialog })),
  media: () => import('./MediaDialog.tsx').then((file) => ({ default: file.MediaDialog })),
  settings: () => import('../settings/SettingsDialog.tsx').then((file) => ({ default: file.SettingsDialog })),
  shortcuts: () => import('./ShortcutsDialog.tsx').then((file) => ({ default: file.ShortcutsDialog })),
} satisfies Record<DialogId, unknown>;

const DIALOGS = {
  export: lazy(LOAD.export),
  autoCaptions: lazy(LOAD.autoCaptions),
  media: lazy(LOAD.media),
  settings: lazy(LOAD.settings),
  shortcuts: lazy(LOAD.shortcuts),
};

/** Fetches them ahead of time, so that the first one opens at once. */
export const loadDialogs = (): Promise<unknown> => Promise.all(Object.values(LOAD).map((load) => load()));

export function Dialogs() {
  const dialog = useStore(ui, (state) => state.dialog);
  if (!dialog) return null;
  const Shown = DIALOGS[dialog];
  return <Suspense><Shown onClose={() => ui.set({ dialog: null })} /></Suspense>;
}
