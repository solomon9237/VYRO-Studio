import { Rewind, TriangleAlert } from 'lucide-react';
import { isTimed } from '../../core/source.ts';
import { toSeconds } from '../../core/time.ts';
import { actions } from '../../store/editor.ts';
import type { Clip } from '../../types/project.ts';
import { ticksToPixels } from './geometry.ts';
import { Waveform } from './Waveform.tsx';
import type { DragMode, Grab } from './useClipDrag.ts';

const CLIP_LABEL: Record<Clip['kind'], string> = { text: 'Text', sticker: 'Sticker', video: 'Video', image: 'Image', audio: 'Audio' };
/** Below this width, handles sit outside the clip so there is still something to hold in the middle. */
const ROOMY = 72;

export interface ClipView {
  clip: Clip;
  name: string;
  /** The file is not on this device. */
  missing: boolean;
  thumbnailUrl: string | null;
  peaks: Uint8Array | undefined;
}

interface ClipBlockProps {
  view: ClipView;
  color: string;
  zoom: number;
  locked: boolean;
  selected: boolean;
  /** How far down the clip in hand is shown from its own row. */
  dragOffset: number;
  dragMode: DragMode | null;
  onGrab: Grab;
}

function Handle({ edge, outside, onGrab, clip }: { edge: 'start' | 'end'; outside: boolean; onGrab: Grab; clip: Clip }) {
  const side = edge === 'start' ? (outside ? 'right-full' : 'left-0') : outside ? 'left-full' : 'right-0';
  return (
    <div
      data-handle={edge}
      onPointerDown={(event) => { event.stopPropagation(); onGrab(event, clip, edge); }}
      className={`absolute inset-y-0 z-10 grid w-2.5 cursor-ew-resize touch-none place-items-center rounded-[4px] bg-gold pointer-coarse:w-6 ${side}`}
    >
      <span className="h-3.5 w-0.5 rounded-full bg-stage/70" />
    </div>
  );
}

export function ClipBlock({ view, color, zoom, locked, selected, dragOffset, dragMode, onGrab }: ClipBlockProps) {
  const { clip, name, missing, thumbnailUrl, peaks } = view;
  const width = Math.max(4, ticksToPixels(clip.duration, zoom) - 1);
  const held = selected && dragMode !== null;
  const editable = selected && !locked;
  return (
    <div className={`absolute inset-y-1.5 ${selected ? 'z-[5]' : ''}`} style={{ left: ticksToPixels(clip.start, zoom), width, transform: held && dragOffset ? `translateY(${dragOffset}px)` : undefined }}>
      <button
        type="button"
        aria-label={`${missing ? 'Missing' : CLIP_LABEL[clip.kind]} clip: ${name}`}
        aria-pressed={selected}
        onPointerDown={(event) => onGrab(event, clip, 'move')}
        onClick={() => actions.select({ type: 'clip', id: clip.id })}
        style={{ backgroundImage: thumbnailUrl ? `linear-gradient(rgb(0 0 0 / 0.45), rgb(0 0 0 / 0.45)), url(${thumbnailUrl})` : undefined, backgroundSize: 'auto 100%' }}
        className={`relative block size-full overflow-hidden rounded-[5px] text-left text-sm whitespace-nowrap text-ink select-none ${clip.kind === 'sticker' ? 'bg-lane-sticker' : color} ${editable ? 'touch-none ring-2 ring-gold' : selected ? 'ring-2 ring-gold' : ''} ${held && dragMode === 'move' ? 'cursor-grabbing opacity-85' : ''}`}
      >
        {peaks && isTimed(clip) && <Waveform clip={clip} peaks={peaks} />}
        <span className={`relative flex items-center gap-1.5 ${editable && width >= ROOMY ? 'px-4 pointer-coarse:px-8' : 'px-2'}`}>
          {missing && <TriangleAlert size={14} aria-hidden className="shrink-0 text-danger" />}
          {held && dragMode !== 'move' ? `${toSeconds(clip.duration).toFixed(2)} s` : name}
          {isTimed(clip) && clip.speed !== 1 && <span className="rounded-sm bg-black/50 px-1 text-xs">{clip.speed}×</span>}
          {clip.kind === 'video' && clip.reversed && <Rewind size={13} aria-label="Reversed" className="shrink-0" />}
        </span>
      </button>
      {selected && clip.kind !== 'audio' && clip.keyframes.filter(({ at }) => at >= 0 && at <= clip.duration).map(({ at }) => (
        <span key={at} aria-hidden className="pointer-events-none absolute bottom-0.5 z-20 size-2 -translate-x-1/2 rotate-45 border border-stage bg-ink" style={{ left: ticksToPixels(at, zoom) }} />
      ))}
      {editable && <Handle edge="start" clip={clip} outside={width < ROOMY} onGrab={onGrab} />}
      {editable && <Handle edge="end" clip={clip} outside={width < ROOMY} onGrab={onGrab} />}
    </div>
  );
}
