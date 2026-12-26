import { Layers, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { clipsUsing, findAsset, isClipLocked } from '../../core/operations.ts';
import { formatClock, toSeconds } from '../../core/time.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { library, relinkFile } from '../../store/library.ts';
import { ui } from '../../store/ui.ts';
import type { MediaAsset } from '../../types/project.ts';
import { ACCEPT_ALL, ACCEPT_AUDIO, ImportButton } from '../panels/ImportButton.tsx';
import { addToTimeline } from '../panels/addToTimeline.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Button } from '../ui/controls.tsx';

function formatSize(bytes: number): string {
  const megabytes = bytes / 1_000_000;
  if (megabytes < 0.1) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return megabytes < 1000 ? `${megabytes.toFixed(1)} MB` : `${(megabytes / 1000).toFixed(2)} GB`;
}

function details(asset: MediaAsset): string {
  const size = asset.kind === 'audio' ? '' : `${asset.width} × ${asset.height}, `;
  const length = asset.kind === 'image' ? '' : `${formatClock(toSeconds(asset.duration))} long, `;
  return size + length + formatSize(asset.size);
}

function Player({ asset, url }: { asset: MediaAsset; url: string }) {
  if (asset.kind === 'image') return <img src={url} alt={asset.name} className="mx-auto max-h-[40dvh] max-w-full" />;
  if (asset.kind === 'audio') return <audio src={url} controls className="w-full" />;
  return <video src={url} controls playsInline className="mx-auto max-h-[40dvh] max-w-full" />;
}

export function MediaDialog({ onClose }: { onClose: () => void }) {
  const id = useStore(ui, (state) => state.mediaId) ?? '';
  const project = useStore(editor, selectProject);
  const file = useStore(library, (state) => state.files[id]);
  const problems = useStore(library, (state) => state.problems);
  const asset = findAsset(project, id);
  const [name, setName] = useState(asset?.name ?? '');
  if (!asset) return null;
  const clips = clipsUsing(project, id);
  const locked = clips.some((clip) => isClipLocked(project, clip));

  return (
    <Dialog title={{ video: 'Video', image: 'Image', audio: 'Sound' }[asset.kind]} onClose={onClose}>
      <div className="space-y-4 p-4 text-sm">
        {file ? (
          <div className="rounded-md bg-stage p-2"><Player asset={asset} url={file.url} /></div>
        ) : (
          <div className="space-y-3">
            <p>This file is not stored on this device any more. Choose it again and your clips will work as before.</p>
            <ImportButton accept={asset.kind === 'audio' ? ACCEPT_AUDIO : ACCEPT_ALL} onFiles={([chosen]) => chosen && void relinkFile(id, chosen)}>Choose file</ImportButton>
            {problems.map((problem) => <p key={problem.id} role="alert" className="text-danger">{problem.message}</p>)}
          </div>
        )}
        <div>
          <input aria-label="File name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} onBlur={() => (name.trim() ? actions.renameAsset(id, name) : setName(asset.name))} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} className="h-10 w-full rounded-md bg-raised px-2.5" />
          <p className="mt-2 text-dim tabular-nums">{details(asset)}</p>
          {file?.copy === 'saving' && <p className="mt-1 text-dim">Keeping a copy on this device…</p>}
          {file?.copy === 'session' && <p className="mt-1 text-danger">Not stored. You will need to choose it again after a refresh.</p>}
        </div>
        {file && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button primary onClick={() => addToTimeline(id)}><Plus size={16} aria-hidden />Add to timeline</Button>
            {asset.kind !== 'audio' && <Button onClick={() => addToTimeline(id, true)}><Layers size={16} aria-hidden />Add as overlay</Button>}
          </div>
        )}
        <div className="border-t border-line pt-4">
          <Button danger disabled={locked} onClick={() => { actions.removeAsset(id); onClose(); }}>
            <Trash2 size={16} aria-hidden />
            {clips.length ? `Delete file and ${clips.length} ${clips.length === 1 ? 'clip' : 'clips'}` : 'Delete file'}
          </Button>
          {locked && <p className="mt-2 text-dim">One of its clips is on a locked track. Unlock the track first.</p>}
        </div>
      </div>
    </Dialog>
  );
}
