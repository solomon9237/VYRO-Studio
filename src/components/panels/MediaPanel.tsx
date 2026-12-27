import { AudioLines, FolderOpen, Mic, Plus, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { formatClock, toSeconds } from '../../core/time.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, selectProject } from '../../store/editor.ts';
import { dismissProblems, importFiles, library } from '../../store/library.ts';
import { ui } from '../../store/ui.ts';
import type { MediaAsset, MediaKind } from '../../types/project.ts';
import { VoiceRecorder } from '../home/VoiceRecorder.tsx';
import { IconButton } from '../ui/controls.tsx';
import { ACCEPT_ALL, ACCEPT_AUDIO, ImportButton } from './ImportButton.tsx';
import { dragMedia } from '../timeline/mediaDrag.ts';
import { addToTimeline } from './addToTimeline.ts';

const FILTERS: { value: MediaKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'video', label: 'Video' },
  { value: 'image', label: 'Image' },
  { value: 'audio', label: 'Audio' },
];

function Tile({ asset }: { asset: MediaAsset }) {
  const file = useStore(library, (state) => state.files[asset.id]);
  return (
    <li className="min-w-0" draggable={Boolean(file)} onDragStart={(event) => dragMedia.start(event, asset.id)} onDragEnd={dragMedia.end}>
      <div className="relative aspect-video overflow-hidden rounded-md bg-stage">
        <button type="button" aria-label={`Open ${asset.name}`} onClick={() => ui.set({ dialog: 'media', mediaId: asset.id })} className="grid size-full place-items-center text-dim outline-offset-[-2px]">
          {!file ? <TriangleAlert size={22} aria-label="File missing" className="text-danger" /> : file.thumbnailUrl ? <img src={file.thumbnailUrl} alt="" draggable={false} className="size-full object-contain" /> : <AudioLines size={22} aria-hidden />}
        </button>
        {asset.kind !== 'image' && <span className="pointer-events-none absolute bottom-1 left-1 rounded-sm bg-black/70 px-1 text-xs tabular-nums">{formatClock(toSeconds(asset.duration))}</span>}
        {file && (
          <button type="button" aria-label={`Add ${asset.name} to timeline`} data-tip="Add to timeline" onClick={() => addToTimeline(asset.id)} className="absolute right-1 bottom-1 grid size-7 place-items-center rounded-full bg-gold text-stage hover:bg-glow pointer-coarse:size-10">
            <Plus size={16} aria-hidden />
          </button>
        )}
      </div>
      <p className="mt-1 truncate text-xs text-dim">{asset.name}</p>
    </li>
  );
}

function Problems() {
  const problems = useStore(library, (state) => state.problems);
  if (problems.length === 0) return null;
  return (
    <div role="alert" className="flex items-start gap-1 rounded-md bg-raised py-2 pl-3 text-sm">
      <ul className="min-w-0 flex-1 space-y-2">
        {problems.map(({ id, file, message }) => (
          <li key={id} className="break-words"><span className="text-danger">{file}</span><br />{message}</li>
        ))}
      </ul>
      <IconButton small icon={X} label="Dismiss" onClick={dismissProblems} />
    </div>
  );
}

export function MediaPanel({ audioOnly }: { audioOnly: boolean }) {
  const media = useStore(editor, (state) => selectProject(state).media);
  const [filter, setFilter] = useState<MediaKind | 'all'>('all');
  const active = audioOnly ? 'audio' : filter;
  const shown = media.filter((asset) => active === 'all' || asset.kind === active);

  return (
    <div className="space-y-3">
      <ImportButton multiple accept={audioOnly ? ACCEPT_AUDIO : ACCEPT_ALL} onFiles={(files) => void importFiles(files)}>
        <FolderOpen size={17} aria-hidden />
        {audioOnly ? 'Import sound' : 'Import files'}
      </ImportButton>
      <Problems />
      {!audioOnly && media.length > 0 && (
        <div role="group" aria-label="Show" className="flex gap-1">
          {FILTERS.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-7 flex-1 rounded-md text-xs pointer-coarse:min-h-10 ${filter === value ? 'bg-hover text-gold' : 'text-dim hover:text-ink'}`}>{label}</button>
          ))}
        </div>
      )}
      {shown.length > 0 ? (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-3 sm:max-lg:grid-cols-4">{shown.map((asset) => <Tile key={asset.id} asset={asset} />)}</ul>
      ) : (
        <p className="text-sm leading-relaxed text-dim">
          {media.length > 0 ? `No ${active === 'all' ? '' : active} files yet.` : `Your ${audioOnly ? 'music and sound' : 'videos, images and music'} will appear here. Files stay on this device and are never uploaded.`}
        </p>
      )}
      {audioOnly && (
        <details className="group rounded-md bg-raised">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden"><Mic size={16} aria-hidden />Record your voice</summary>
          <div className="px-3 pb-3"><VoiceRecorder action="Add at playhead" onUse={(file) => void importFiles([file], (id) => addToTimeline(id))} /></div>
        </details>
      )}
      {audioOnly && <p className="text-sm text-dim">Select a clip on the timeline to change its volume, fades and speed.</p>}
    </div>
  );
}
