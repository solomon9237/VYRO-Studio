import { Rewind, TriangleAlert } from 'lucide-react';
import { isPicture, isTimed } from '../../core/source.ts';
import { toSeconds } from '../../core/time.ts';
import type { Filmstrip } from '../../engine/media/filmstrip.ts';
import { actions } from '../../store/editor.ts';
import type { Clip, TrackKind } from '../../types/project.ts';
import { Frames } from './Frames.tsx';
import { ticksToPixels } from './geometry.ts';
import type { DragMode, Grab } from './useClipDrag.ts';
import type { VisibleRange } from './useVisibleRange.ts';
import { Waveform } from './Waveform.tsx';

const CLIP_LABEL: Record<Clip['kind'], string> = { text: 'Text', sticker: 'Sticker', video: 'Video', image: 'Image', audio: 'Audio' };
const COLOR: Record<TrackKind, string> = { text: 'bg-lane-text', overlay: 'bg-lane-overlay', video: 'bg-lane-video', audio: 'bg-lane-audio' };
/** Below this width, handles sit outside the clip so there is still something to hold in the middle. */
const ROOMY = 72;
/** Space between a clip and the edges of its row. */
export const CLIP_INSET = 3;

export interface ClipView {
  clip: Clip;
  name: string;
  /** The file is not on this device. */
  missing: boolean;
  thumbnailUrl: string | null;
  strip: Filmstrip | undefined;
  peaks: Uint8Array | undefined;
}

interface ClipBlockProps {
  view: ClipView;
  trackKind: TrackKind;
  rowHeight: number;
  zoom: number;
  range: VisibleRange;
  locked: boolean;
  selected: boolean;
  /** Phones leave out names and sound on pictures, where they would hide what matters. */
  compact: boolean;
  /** How far down the clip in hand is shown from its own row. */
  dragOffset: number;
  dragMode: DragMode | null;
  onGrab: Grab;
}

function Handle({ edge, outside, onGrab, clip }: { edge: 'start' | 'end'; outside: boolean; onGrab: Grab; clip: Clip }) {
  const side = edge === 'start' ? (outside ? 'right-full rounded-l-md' : 'left-0 rounded-l-md') : outside ? 'left-full rounded-r-md' : 'right-0 rounded-r-md';
  return (
    <div
      data-handle={edge}
      onPointerDown={(event) => { event.stopPropagation(); onGrab(event, clip, edge); }}
      className={`absolute inset-y-0 z-10 grid w-2.5 cursor-ew-resize touch-none place-items-center bg-gold pointer-coarse:w-5 ${side}`}
    >
      {/* A wider area than is drawn, so a thumb can find it. */}
      <span aria-hidden className={`absolute -inset-y-1 w-9 pointer-fine:hidden ${edge === 'start' ? 'right-0' : 'left-0'}`} />
      <span className="h-4 w-0.5 rounded-full bg-stage/70" />
    </div>
  );
}

export function ClipBlock({ view, trackKind, rowHeight, zoom, range, locked, selected, compact, dragOffset, dragMode, onGrab }: ClipBlockProps) {
  const { clip, name, missing, thumbnailUrl, strip, peaks } = view;
  const width = Math.max(4, ticksToPixels(clip.duration, zoom) - 1);
  const held = selected && dragMode !== null;
  const editable = selected && !locked;
  const picture = isPicture(clip) && !missing;
  const handleRoom = editable && width >= ROOMY;
  const length = `${toSeconds(clip.duration).toFixed(held ? 2 : 1)} s`;
  const showName = !picture || !compact;

  return (
    <div className={`absolute ${selected ? 'z-[5]' : ''}`} style={{ top: CLIP_INSET, bottom: CLIP_INSET, left: ticksToPixels(clip.start, zoom), width, transform: held && dragOffset ? `translateY(${dragOffset}px)` : undefined }}>
      <button
        type="button"
        aria-label={`${missing ? 'Missing' : CLIP_LABEL[clip.kind]} clip: ${name}`}
        aria-pressed={selected}
        onPointerDown={(event) => onGrab(event, clip, 'move')}
        onClick={() => actions.select({ type: 'clip', id: clip.id })}
        className={`relative block size-full overflow-hidden rounded-md text-left text-xs whitespace-nowrap text-ink select-none ${clip.kind === 'sticker' ? 'bg-lane-sticker' : COLOR[trackKind]} ${editable ? 'touch-none' : ''} ${held && dragMode === 'move' ? 'cursor-grabbing opacity-85' : ''}`}
      >
        {picture && <Frames clip={clip} strip={strip} thumbnailUrl={thumbnailUrl} size={rowHeight - CLIP_INSET * 2} zoom={zoom} range={range} />}
        {peaks && isTimed(clip) && !(compact && picture) && <Waveform clip={clip} peaks={peaks} />}
        <span className={`absolute left-0 flex max-w-full items-center gap-1.5 ${picture ? 'bottom-1' : 'inset-y-0'} ${handleRoom ? 'px-4 pointer-coarse:px-6.5' : 'px-2'}`}>
          {missing && <TriangleAlert size={14} aria-hidden className="shrink-0 text-danger" />}
          {showName && <span className={picture ? 'truncate rounded-sm bg-black/60 px-1' : 'truncate'}>{name}</span>}
          {selected && picture && <span className="rounded-sm bg-black/60 px-1 tabular-nums">{length}</span>}
          {held && !picture && dragMode !== 'move' && <span className="rounded-sm bg-black/50 px-1 tabular-nums">{length}</span>}
          {isTimed(clip) && clip.speed !== 1 && <span className="rounded-sm bg-black/60 px-1">{clip.speed}×</span>}
          {clip.kind === 'video' && clip.reversed && <Rewind size={13} aria-label="Reversed" className="shrink-0" />}
        </span>
      </button>
      {selected && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-md border-2 border-gold" />}
      {selected && clip.kind !== 'audio' && clip.keyframes.filter(({ at }) => at >= 0 && at <= clip.duration).map(({ at }) => (
        <span key={at} aria-hidden data-keyframe className="pointer-events-none absolute top-1/2 z-20 size-2 -translate-1/2 rotate-45 border border-stage bg-ink" style={{ left: ticksToPixels(at, zoom) }} />
      ))}
      {editable && <Handle edge="start" clip={clip} outside={!handleRoom} onGrab={onGrab} />}
      {editable && <Handle edge="end" clip={clip} outside={!handleRoom} onGrab={onGrab} />}
    </div>
  );
}
