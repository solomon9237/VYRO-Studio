import { AudioLines, Blend, Eye, EyeOff, Film, Layers, Lock, LockOpen, Plus, Type, Volume2, VolumeX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { isPicture } from '../../core/source.ts';
import { seek } from '../../engine/playback.ts';
import { actions } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import type { Track, TrackKind } from '../../types/project.ts';
import { IconButton } from '../ui/controls.tsx';
import { ClipBlock } from './ClipBlock.tsx';
import type { ClipView } from './ClipBlock.tsx';
import { pixelsToTicks, ticksToPixels, TRACK_HEIGHT } from './geometry.ts';
import type { DragMode, Grab } from './useClipDrag.ts';

const ICON: Record<TrackKind, LucideIcon> = { text: Type, overlay: Layers, video: Film, audio: AudioLines };
const COLOR: Record<TrackKind, string> = { text: 'bg-lane-text', overlay: 'bg-lane-overlay', video: 'bg-lane-video', audio: 'bg-lane-audio' };

interface TrackRowProps {
  track: Track;
  clips: ClipView[];
  selectedClip: string | null;
  selected: boolean;
  zoom: number;
  headerWidth: number;
  contentWidth: number;
  compact: boolean;
  onGrab: Grab;
  justDragged: () => boolean;
  dragMode: DragMode | null;
  dragOffset: number;
}

/** Places on this track where a transition can go: two pictures that touch. */
function cutsIn(views: ClipView[]): { id: string; at: number; active: boolean }[] {
  const pictures = views.map(({ clip }) => clip).filter(isPicture);
  const ends = new Set(pictures.map((clip) => clip.start + clip.duration));
  return pictures.filter((clip) => ends.has(clip.start)).map((clip) => ({ id: clip.id, at: clip.start, active: clip.transition !== null }));
}

export const TrackRow = memo(function TrackRow({ track, clips, selectedClip, selected, zoom, headerWidth, contentWidth, compact, onGrab, justDragged, dragMode, dragOffset }: TrackRowProps) {
  const Icon = ICON[track.kind];
  const openTrack = () => {
    actions.select({ type: 'track', id: track.id });
    if (compact) ui.set({ sheet: 'properties' });
  };
  const openCut = (id: string) => {
    actions.select({ type: 'clip', id });
    ui.set({ panel: 'transitions', sheet: compact ? 'panel' : null });
  };
  return (
    <div role="group" aria-label={track.name} className="flex border-t border-line" style={{ height: TRACK_HEIGHT }}>
      <div style={{ width: headerWidth }} className={`sticky left-0 z-20 flex shrink-0 items-center border-r border-line pr-1 ${selected ? 'bg-raised' : 'bg-panel'}`}>
        <button type="button" onClick={openTrack} aria-pressed={selected} data-tip={compact ? undefined : 'Track options'} aria-label={`${track.name} options`} className={`flex h-full min-w-0 flex-1 items-center gap-2 pl-3 text-left text-sm ${selected ? 'text-gold' : 'text-dim hover:text-ink'}`}>
          <Icon size={15} aria-hidden className="shrink-0" />
          {!compact && <span className="truncate">{track.name}</span>}
        </button>
        {!compact && track.kind !== 'audio' && (
          <IconButton small icon={track.hidden ? EyeOff : Eye} label={track.hidden ? 'Show track' : 'Hide track'} pressed={track.hidden} onClick={() => actions.updateTrack(track.id, { hidden: !track.hidden })} />
        )}
        {!compact && track.kind !== 'text' && (
          <IconButton small icon={track.muted ? VolumeX : Volume2} label={track.muted ? 'Unmute track' : 'Mute track'} pressed={track.muted} onClick={() => actions.updateTrack(track.id, { muted: !track.muted })} />
        )}
        {!compact && <IconButton small icon={track.locked ? Lock : LockOpen} label={track.locked ? 'Unlock track' : 'Lock track'} pressed={track.locked} onClick={() => actions.updateTrack(track.id, { locked: !track.locked })} />}
        {compact && (track.locked ? <Lock size={13} aria-label="Locked" className="text-gold" /> : track.hidden ? <EyeOff size={13} aria-label="Hidden" className="text-gold" /> : track.muted && <VolumeX size={13} aria-label="Muted" className="text-gold" />)}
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
          <ClipBlock key={view.clip.id} view={view} color={COLOR[track.kind]} zoom={zoom} locked={track.locked} selected={view.clip.id === selectedClip} dragOffset={dragOffset} dragMode={dragMode} onGrab={onGrab} />
        ))}
        {!track.locked && !dragMode && cutsIn(clips).map(({ id, at, active }) => (
          // Hidden beside a selected clip, where the trim handles need the space.
          clips.some(({ clip }) => clip.id === selectedClip && (clip.start === at || clip.start + clip.duration === at)) ? null : (
            <button key={id} type="button" aria-label={active ? 'Change transition' : 'Add transition'} data-tip={active ? 'Change transition' : 'Add transition'} onClick={() => openCut(id)} style={{ left: ticksToPixels(at, zoom) }} className={`absolute top-1/2 z-[6] grid size-5 -translate-1/2 place-items-center rounded-[4px] border border-stage pointer-coarse:size-7 ${active ? 'bg-gold text-stage' : 'bg-ink text-stage hover:bg-glow'}`}>
              {active ? <Blend size={12} aria-hidden /> : <Plus size={12} aria-hidden />}
            </button>
          )
        ))}
      </div>
    </div>
  );
});
