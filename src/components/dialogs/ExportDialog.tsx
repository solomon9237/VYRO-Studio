import { useState } from 'react';
import { projectDuration } from '../../core/operations.ts';
import { getProject } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Segmented } from '../ui/controls.tsx';
import { ImageExport } from './ImageExport.tsx';
import { VideoExport } from './VideoExport.tsx';

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<'video' | 'image'>(projectDuration(getProject()) > 0 ? ui.get().exportKind : 'image');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Export" onClose={onClose} busy={busy}>
      <div className="space-y-4 p-4 text-sm">
        {!busy && <Segmented label="What to export" value={kind} onChange={setKind} options={[{ value: 'video', label: 'Video' }, { value: 'image', label: 'This frame as an image' }]} />}
        {kind === 'video' ? <VideoExport onBusy={setBusy} /> : <ImageExport />}
      </div>
    </Dialog>
  );
}
