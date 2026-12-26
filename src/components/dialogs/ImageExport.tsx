import { useEffect, useState } from 'react';
import { formatTimecode } from '../../core/time.ts';
import { renderStill } from '../../engine/compositor.ts';
import { mediaReady, pictureFor } from '../../engine/media/mediaEngine.ts';
import { playback } from '../../engine/playback.ts';
import { getProject } from '../../store/editor.ts';
import { SaveFile } from './SaveFile.tsx';

export function ImageExport() {
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const project = getProject();
  const { tick } = playback.get();

  useEffect(() => {
    let url = '';
    let closed = false;
    mediaReady(getProject(), playback.get().tick, 4000)
      .then(() => renderStill(getProject(), playback.get().tick, pictureFor))
      .then((blob) => {
        if (closed) return;
        url = URL.createObjectURL(blob);
        setResult({ blob, url });
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'The image could not be created.'));
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  return (
    <>
      <div className="grid h-[34dvh] place-items-center rounded-md bg-stage p-2">
        {result && <img src={result.url} alt="Frame to export" className="max-h-[calc(34dvh-16px)] max-w-full border border-line" />}
        {error && <p role="alert" className="text-danger">{error}</p>}
        {!result && !error && <p className="text-dim">Preparing image…</p>}
      </div>
      <p className="text-dim">Frame at {formatTimecode(tick, project.frameRate)}, {project.canvas.width} × {project.canvas.height}, no watermark.</p>
      {result && <SaveFile {...result} extension="png" label="Download image" />}
    </>
  );
}
