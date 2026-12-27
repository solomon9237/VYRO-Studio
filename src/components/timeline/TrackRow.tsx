import { AudioLines, Eye, EyeOff, Film, Layers, Lock, LockOpen, Type, Volume2, VolumeX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { seek } from '../../engine/playback.ts';
import { actions } from '../../store/editor.ts';
import type { Track, TrackKind } from '../../types/project.ts';
import { IconButton } from '../ui/controls.tsx';
import { ClipBlock } from './ClipBlock.tsx';
import type { ClipView } from './ClipBlock.tsx';
import { Cuts } from './Cuts.tsx';
import { pixelsToTicks } from './geometry.ts';
import type { DragMode, Grab } from './useClipDrag.ts';
import type { VisibleRange } from './useVisibleRange.ts';

const ICON: Record<TrackKind, LucideIcon> = { text: Type, overlay: Layers, video: Film, audio: AudioLines };
interface TrackRowProps {
  track: Track;
  clips: ClipView[];
  selectedClip: string | null;
  selected: boolean;
  zoom: number;
  headerWidth: number;
  contentWidth: number;
  range: VisibleRange;
  height: number;
  onGrab: Grab;
  justDragged: () => boolean;
  dragMode: DragMode | null;
  dragOffset: number;
}

export const TrackRow = memo(function TrackRow({ track, clips, selectedClip, selected, zoom, headerWidth, contentWidth, range, height, onGrab, justDragged, dragMode, dragOffset }: TrackRowProps) {
  const Icon = ICON[track.kind];
  const openTrack = () => actions.select({ type: 'track', id: track.id });
  return (
    <div role="group" aria-label={track.name} className="flex border-t border-line" style={{ height }}>
      <div style={{ width: headerWidth }} className={`sticky left-0 z-20 flex shrink-0 items-center border-r border-line pr-1 ${selected ? 'bg-raised' : 'bg-panel'}`}>
        <button type="button" onClick={openTrack} aria-pressed={selected} data-tip="Track options" aria-label={`${track.name} options`} className={`flex h-full min-w-0 flex-1 items-center gap-2 pl-3 text-left text-sm ${selected ? 'text-gold' : 'text-dim hover:text-ink'}`}>
          <Icon size={15} aria-hidden className="shrink-0" />
          <span className="truncate">{track.name}</span>
        </button>
        {track.kind !== 'audio' && (
          <IconButton small icon={track.hidden ? EyeOff : Eye} label={track.hidden ? 'Show track' : 'Hide track'} pressed={track.hidden} onClick={() => actions.updateTrack(track.id, { hidden: !track.hidden })} />
        )}
        {track.kind !== 'text' && (
          <IconButton small icon={track.muted ? VolumeX : Volume2} label={track.muted ? 'Unmute track' : 'Mute track'} pressed={track.muted} onClick={() => actions.updateTrack(track.id, { muted: !track.muted })} />
        )}
        <IconButton small icon={track.locked ? Lock : LockOpen} label={track.locked ? 'Unlock track' : 'Lock track'} pressed={track.locked} onClick={() => actions.updateTrack(track.id, { locked: !track.locked })} />
      </div>
      <div
        className={`relative ${track.hidden ? 'opacity-40' : ''}`}
        style={{ width: contentWidth }}
        onClick={(event) => {
          if (event.target !== event.currentTarget || justDragged()) return;
          actions.select(null);
          seek(pixelsToTicks(event.clientX - event.currentTarget.getBoundingClientRect().left, zoom));
        }}
      >
        {clips.map((view) => (
          <ClipBlock key={view.clip.id} view={view} trackKind={track.kind} rowHeight={height} zoom={zoom} range={range} locked={track.locked} selected={view.clip.id === selectedClip} compact={false} dragOffset={dragOffset} dragMode={dragMode} onGrab={onGrab} />
        ))}
        {!track.locked && !dragMode && <Cuts clips={clips} selectedClip={selectedClip} zoom={zoom} />}
      </div>
    </div>
  );
});
