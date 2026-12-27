import { useEffect, useRef, useState } from 'react';
import { projectDuration } from '../../core/operations.ts';
import { hasFile } from '../../core/source.ts';
import { formatClock, toSeconds } from '../../core/time.ts';
import { estimateBytes, exportSize, exportVideo } from '../../engine/export/exporter.ts';
import type { ExportProgress, ExportSettings } from '../../engine/export/exporter.ts';
import { withEnding } from '../../engine/ending.ts';
import { getProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import { preferences } from '../../store/preferences.ts';
import type { FrameRate } from '../../types/project.ts';
import { Button, Row, Segmented } from '../ui/controls.tsx';
import { keepAwake } from './keepAwake.ts';
import { SaveFile } from './SaveFile.tsx';

type Stage =
  | { name: 'settings'; error?: string }
  | { name: 'working'; progress: ExportProgress }
  | { name: 'done'; blob: Blob; url: string };

const megabytes = (bytes: number): string => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`);

function timeLeft(seconds: number | null): string {
  if (seconds === null) return 'Working out the time left…';
  if (seconds < 1) return 'Finishing…';
  if (seconds < 60) return `About ${Math.ceil(seconds)} seconds left`;
  const minutes = Math.ceil(seconds / 60);
  return `About ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
}

function explain(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'There is not enough free space on this device. Free some up or export at 720p.';
  return error instanceof Error && error.message ? error.message : 'The video could not be made. Try 720p, or close other apps and tabs.';
}

export function VideoExport({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const { ending, endingText } = preferences.get();
  const [project] = useState(() => (ending ? withEnding(getProject(), endingText) : getProject()));
  const [stage, setStage] = useState<Stage>({ name: 'settings' });
  const [settings, setSettings] = useState<ExportSettings>({ resolution: 1080, fps: project.frameRate, soundQuality: 192_000 });
  const abort = useRef<AbortController | null>(null);
  const url = useRef('');

  useEffect(() => () => {
    abort.current?.abort();
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  // Closing the page would throw the work away, so the browser asks first.
  const working = stage.name === 'working';
  useEffect(() => {
    if (!working) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [working]);

  const length = projectDuration(project);
  if (length === 0) return <p className="text-dim">Add something to the timeline first.</p>;
  const { files } = library.get();
  const missing = project.clips.some((clip) => hasFile(clip) && !files[clip.mediaId]);
  if (missing) return <p className="text-danger">Some files in this project are missing. Open them in the media library and choose them again.</p>;

  const start = async () => {
    const controller = new AbortController();
    abort.current = controller;
    onBusy(true);
    setStage({ name: 'working', progress: { done: 0, total: 1, secondsLeft: null } });
    const letSleep = await keepAwake();
    try {
      const blob = await exportVideo(project, files, settings, (progress) => setStage({ name: 'working', progress }), controller.signal);
      url.current = URL.createObjectURL(blob);
      setStage({ name: 'done', blob, url: url.current });
    } catch (error) {
      if (!controller.signal.aborted) console.error('Export failed', error);
      setStage({ name: 'settings', ...(controller.signal.aborted ? {} : { error: explain(error) }) });
    } finally {
      letSleep();
      onBusy(false);
    }
  };

  if (stage.name === 'working') {
    const { done, total, secondsLeft } = stage.progress;
    const percent = Math.floor((done / total) * 100);
    return (
      <div className="space-y-4">
        <div className="flex items-baseline justify-between">
          <span className="text-3xl font-medium tabular-nums">{percent}%</span>
          <span className="text-dim tabular-nums">{timeLeft(secondsLeft)}</span>
        </div>
        <div role="progressbar" aria-label="Export progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-raised">
          <div className="h-full bg-gold" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <p className="text-dim">Keep this page open and on screen until it finishes.</p>
        <Button onClick={() => abort.current?.abort()}>Cancel export</Button>
      </div>
    );
  }

  if (stage.name === 'done') {
    return (
      <div className="space-y-4">
        <video src={stage.url} controls playsInline className="mx-auto max-h-[42dvh] max-w-full rounded-md bg-stage" />
        <p className="text-dim">MP4, {megabytes(stage.blob.size)}{ending ? '' : ', no watermark'}.</p>
        <SaveFile blob={stage.blob} url={stage.url} extension="mp4" label="Download video" />
        <Button onClick={() => setStage({ name: 'settings' })}>Export again</Button>
      </div>
    );
  }

  const { width, height } = exportSize(project, settings.resolution);
  const rates = [...new Set<FrameRate>([project.frameRate, 30, 60])].sort((a, b) => a - b);
  return (
    <div className="space-y-3">
      <Row label="Resolution"><Segmented label="Resolution" value={settings.resolution} onChange={(resolution) => setSettings({ ...settings, resolution })} options={[{ value: 720, label: '720p' }, { value: 1080, label: '1080p' }]} /></Row>
      <Row label="Frames per second"><Segmented label="Frames per second" value={settings.fps} onChange={(fps) => setSettings({ ...settings, fps })} options={rates.map((value) => ({ value, label: String(value) }))} /></Row>
      <Row label="Sound quality"><Segmented label="Sound quality" value={settings.soundQuality} onChange={(soundQuality) => setSettings({ ...settings, soundQuality })} options={[{ value: 128_000, label: 'Smaller' }, { value: 192_000, label: 'Good' }, { value: 256_000, label: 'Best' }]} /></Row>
      <p className="text-dim tabular-nums">MP4, {width} × {height}, {formatClock(Math.ceil(toSeconds(length)))} long, up to about {megabytes(estimateBytes(project, settings))}. {ending ? 'Your ending is added after the video.' : 'No watermark.'}</p>
      {stage.error && <p role="alert" className="text-danger">{stage.error}</p>}
      <div className="*:w-full"><Button primary onClick={() => void start()}>Export video</Button></div>
      <p className="text-dim">The video is made on this device. Nothing is uploaded.</p>
    </div>
  );
}
