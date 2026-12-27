import { Redo2, Save, Settings, Undo2, UserRound, X } from 'lucide-react';
import { useState } from 'react';
import { MOD, isMac } from '../../hooks/useShortcuts.ts';
import { pause } from '../../engine/playback.ts';
import { saveNow, showHome } from '../../storage/session.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import type { SaveStatus } from '../../store/ui.ts';
import { IconButton } from '../ui/controls.tsx';
import { Logo } from '../ui/Logo.tsx';

const STATUS: Record<SaveStatus, string> = {
  saved: 'Saved on this device',
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  failed: 'Could not save',
};

function ProjectName() {
  const name = useStore(editor, (state) => selectProject(state).name);
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label="Project name"
      data-tip="Rename project"
      maxLength={80}
      value={draft ?? name}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => { if (draft !== null) actions.rename(draft); setDraft(null); }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(name);
      }}
      className="h-8 w-full min-w-0 truncate rounded-md bg-transparent px-2 font-medium hover:bg-raised focus:bg-raised sm:max-w-64"
    />
  );
}

const openDialog = (dialog: 'settings' | 'export') => { pause(); ui.set({ dialog }); };

const SaveButton = ({ status, hint }: { status: SaveStatus; hint?: string }) => (
  <IconButton icon={Save} label={hint ? 'Save' : `Save. ${STATUS[status]}`} shortcut={hint} onClick={() => void saveNow()} pressed={status === 'unsaved' || status === 'failed'} />
);

const ExportButton = () => (
  <button type="button" aria-label="Export" data-tour="export" onClick={() => openDialog('export')} className="flex h-9 shrink-0 items-center gap-2 rounded-md bg-gold px-4 text-sm font-medium text-stage transition-colors hover:bg-glow">
    Export
  </button>
);

/** Phone version. Undo and redo sit under the preview, closer to the thumb. */
export function CompactTopBar() {
  const status = useStore(ui, (state) => state.saveStatus);
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 bg-stage px-2">
      <IconButton icon={X} label="Close project" onClick={() => void showHome()} />
      <div className="min-w-0 flex-1"><ProjectName /></div>
      <SaveButton status={status} />
      <ExportButton />
    </header>
  );
}

export function TopBar() {
  const canUndo = useStore(editor, (state) => state.history.past.length > 0);
  const canRedo = useStore(editor, (state) => state.history.future.length > 0);
  const status = useStore(ui, (state) => state.saveStatus);
  const initial = useStore(preferences, (state) => state.displayName.trim().charAt(0).toUpperCase());

  return (
    <header className="flex h-13 shrink-0 items-center gap-1 border-b border-line px-2 sm:px-3">
      <button type="button" aria-label="Home" data-tip="Home" onClick={() => void showHome()} className="flex h-10 shrink-0 items-center gap-1.5 rounded-md px-1.5 hover:bg-raised">
        <Logo size={26} />
        <span className="mr-1 font-medium whitespace-nowrap">VYRO Studio</span>
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <ProjectName />
        <span role="status" className={`text-sm whitespace-nowrap ${status === 'failed' ? 'text-danger' : 'text-dim'}`}>{STATUS[status]}</span>
      </div>
      <IconButton icon={Undo2} label="Undo" shortcut={`${MOD}Z`} onClick={actions.undo} disabledReason={!canUndo && 'Nothing to undo'} />
      <IconButton icon={Redo2} label="Redo" shortcut={`${MOD}${isMac ? '⇧' : 'Shift+'}Z`} onClick={actions.redo} disabledReason={!canRedo && 'Nothing to redo'} />
      <SaveButton status={status} hint={`${MOD}S`} />
      <IconButton icon={Settings} label="Settings" onClick={() => openDialog('settings')} />
      <button type="button" aria-label="Profile and settings" data-tip="Profile and settings" onClick={() => openDialog('settings')} className="mx-1 grid size-8 shrink-0 place-items-center rounded-full bg-raised text-sm font-medium text-gold hover:bg-hover">
        {initial || <UserRound size={16} aria-hidden />}
      </button>
      <ExportButton />
    </header>
  );
}
