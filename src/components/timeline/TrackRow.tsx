import { AudioLines, Eye, EyeOff, Film, Layers, Lock, LockOpen, TriangleAlert, Type, Volume2, VolumeX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { seek } from '../../engine/playback.ts';
import { actions } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import type { Clip, Track, TrackKind } from '../../types/project.ts';
import { IconButton } from '../ui/controls.tsx';
import { pixelsToTicks, ticksToPixels, TRACK_HEIGHT } from './geometry.ts';

const ICON: Record<TrackKind, LucideIcon> = { text: Type, overlay: Layers, video: Film, audio: AudioLines };
const COLOR: Record<TrackKind, string> = { text: 'bg-lane-text', overlay: 'bg-lane-overlay', video: 'bg-lane-video', audio: 'bg-lane-audio' };

const CLIP_LABEL: Record<Clip['kind'], string> = { text: 'Text', video: 'Video', image: 'Image', audio: 'Audio' };

export interface ClipView {
  clip: Clip;
  name: string;
  /** The file is not on this device. */
  missing: boolean;
  thumbnailUrl: string | null;
}

interface TrackRowProps {
  track: Track;
  clips: ClipView[];
  selectedClip: string | null;
  selected: boolean;
  zoom: number;
  headerWidth: number;
  contentWidth: number;
  compact: boolean;
}

export const TrackRow = memo(function TrackRow({ track, clips, selectedClip, selected, zoom, headerWidth, contentWidth, compact }: TrackRowProps) {
  const Icon = ICON[track.kind];
  const openTrack = () => {
    actions.select({ type: 'track', id: track.id });
    if (compact) ui.set({ sheet: 'properties' });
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
          if (event.target !== event.currentTarget) return;
          actions.select(null);
          seek(pixelsToTicks(event.clientX - event.currentTarget.getBoundingClientRect().left, zoom));
        }}
      >
        {clips.map(({ clip, name, missing, thumbnailUrl }) => (
          <button
            key={clip.id}
            type="button"
            aria-label={`${missing ? 'Missing' : CLIP_LABEL[clip.kind]} clip: ${name}`}
            aria-pressed={clip.id === selectedClip}
            onClick={() => actions.select({ type: 'clip', id: clip.id })}
            style={{ left: ticksToPixels(clip.start, zoom), width: Math.max(4, ticksToPixels(clip.duration, zoom) - 1), backgroundImage: thumbnailUrl ? `linear-gradient(rgb(0 0 0 / 0.45), rgb(0 0 0 / 0.45)), url(${thumbnailUrl})` : undefined, backgroundSize: 'auto 100%' }}
            className={`absolute inset-y-1.5 overflow-hidden rounded-[5px] text-left text-sm whitespace-nowrap text-ink ${COLOR[track.kind]} ${clip.id === selectedClip ? 'ring-2 ring-gold' : ''}`}
          >
            <span className="flex items-center gap-1.5 px-2">
              {missing && <TriangleAlert size={14} aria-hidden className="shrink-0 text-danger" />}
              {name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
});
