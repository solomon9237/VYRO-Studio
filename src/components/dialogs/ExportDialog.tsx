import { useEffect, useState } from 'react';
import { formatTimecode } from '../../core/time.ts';
import { renderStill } from '../../engine/compositor.ts';
import { mediaReady, pictureFor } from '../../engine/media/mediaEngine.ts';
import { playback } from '../../engine/playback.ts';
import { getProject } from '../../store/editor.ts';
import { Dialog } from '../ui/Dialog.tsx';

const fileName = (name: string) => `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'VYRO Studio'}.png`;

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const project = getProject();
  const { tick } = playback.get();

  useEffect(() => {
    let objectUrl = '';
    let closed = false;
    mediaReady(getProject(), playback.get().tick, 4000)
      .then(() => renderStill(getProject(), playback.get().tick, pictureFor))
      .then((blob) => {
        if (closed) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'The image could not be created.'));
    return () => {
      closed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  return (
    <Dialog title="Export" onClose={onClose}>
      <div className="space-y-4 p-4 text-sm">
        <div className="grid h-[38dvh] place-items-center rounded-md bg-stage p-2">
          {url && <img src={url} alt="Frame to export" className="max-h-[calc(38dvh-16px)] max-w-full border border-line" />}
          {error && <p role="alert" className="text-danger">{error}</p>}
          {!url && !error && <p className="text-dim">Preparing image…</p>}
        </div>
        <p className="text-dim">
          Current frame at {formatTimecode(tick, project.frameRate)}, {project.canvas.width} × {project.canvas.height}, no watermark. On a phone you can also press and hold the image to save it.
        </p>
        {url && (
          <a href={url} download={fileName(project.name)} className="flex min-h-11 items-center justify-center rounded-md bg-gold font-medium text-stage hover:bg-glow">
            Download image
          </a>
        )}
        <p className="border-t border-line pt-3 text-dim">MP4 video export is not built yet. It arrives in Phase 6.</p>
      </div>
    </Dialog>
  );
}
