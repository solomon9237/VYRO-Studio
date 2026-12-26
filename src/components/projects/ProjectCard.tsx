import { Archive, Copy, Film, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { projectDuration } from '../../core/operations.ts';
import { formatClock, toSeconds } from '../../core/time.ts';
import type { SavedProject } from '../../storage/projectDb.ts';
import { Button, IconButton } from '../ui/controls.tsx';

export interface CardActions {
  open: () => void;
  rename: (name: string) => void;
  duplicate: () => void;
  backUp: () => void;
  remove: () => void;
}

function changed(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60_000);
  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (minutes < 24 * 60) return relative.format(-Math.round(minutes / 60), 'hour');
  if (minutes < 7 * 24 * 60) return relative.format(-Math.round(minutes / 1440), 'day');
  return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Cover({ blob }: { blob: Blob | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url ? <img src={url} alt="" className="absolute inset-0 size-full object-contain" /> : <Film size={28} aria-hidden className="text-dim" />;
}

export function ProjectCard({ saved, elsewhere, busy, actions }: { saved: SavedProject; elsewhere: boolean; busy: boolean; actions: CardActions }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { project, name } = saved;
  const canOpen = project !== null && !elsewhere;
  const reason = elsewhere ? 'Open in another tab' : 'This version cannot open it';
  const finish = () => {
    if (draft !== null && draft.trim() && draft.trim() !== name) actions.rename(draft);
    setDraft(null);
  };

  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-panel">
      <button type="button" disabled={!canOpen || busy} onClick={actions.open} aria-label={`Open ${name}`} className="relative grid aspect-video w-full place-items-center overflow-hidden bg-stage outline-offset-[-3px] transition-opacity hover:opacity-85 disabled:opacity-50">
        <Cover blob={saved.cover} />
      </button>
      <div className="px-3 pt-2.5">
        {draft === null ? (
          <p className="truncate font-medium">{name}</p>
        ) : (
          <input autoFocus aria-label="Project name" value={draft} maxLength={80} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setDraft(event.target.value)} onBlur={finish} onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') setDraft(null);
          }} className="h-7 w-full rounded-md bg-raised px-2" />
        )}
        <p className="mt-0.5 truncate text-sm text-dim tabular-nums">
          {canOpen && project ? `${changed(saved.updatedAt)}, ${formatClock(Math.ceil(toSeconds(projectDuration(project))))} long` : reason}
        </p>
      </div>
      {confirming ? (
        <div className="space-y-2 p-3 text-sm">
          <p>Delete this project and its files? This cannot be undone.</p>
          <div className="flex gap-2">
            <Button danger onClick={actions.remove}>Delete</Button>
            <Button onClick={() => setConfirming(false)}>Keep it</Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-between px-1.5 py-1">
          <IconButton icon={Pencil} label={`Rename ${name}`} onClick={() => setDraft(name)} disabledReason={(!canOpen && reason) || (busy && 'Working…')} />
          <IconButton icon={Copy} label={`Duplicate ${name}`} onClick={actions.duplicate} disabledReason={(!project && reason) || (busy && 'Working…')} />
          <IconButton icon={Archive} label={`Back up ${name}`} onClick={actions.backUp} disabledReason={(!project && reason) || (busy && 'Working…')} />
          <IconButton icon={Trash2} label={`Delete ${name}`} onClick={() => setConfirming(true)} disabledReason={(elsewhere && reason) || (busy && 'Working…')} />
        </div>
      )}
    </li>
  );
}
