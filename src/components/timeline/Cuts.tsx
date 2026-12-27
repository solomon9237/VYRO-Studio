import { Blend, Plus } from 'lucide-react';
import { isPicture } from '../../core/source.ts';
import { actions } from '../../store/editor.ts';
import { openPanel } from '../../store/ui.ts';
import type { ClipView } from './ClipBlock.tsx';
import { ticksToPixels } from './geometry.ts';

/** A button on each cut between two pictures that touch, for its transition. */
export function Cuts({ clips, selectedClip, zoom }: { clips: ClipView[]; selectedClip: string | null; zoom: number }) {
  const pictures = clips.map(({ clip }) => clip).filter(isPicture);
  const endings = new Map(pictures.map((clip) => [clip.start + clip.duration, clip.id]));
  return pictures.map((clip) => {
    const before = endings.get(clip.start);
    // Hidden beside a selected clip, where the trim handles need the space.
    if (!before || before === selectedClip || clip.id === selectedClip) return null;
    const active = clip.transition !== null;
    const label = active ? 'Change transition' : 'Add transition';
    return (
      <button
        key={clip.id}
        type="button"
        aria-label={label}
        data-tip={label}
        onClick={() => {
          actions.select({ type: 'clip', id: clip.id });
          openPanel('transitions');
        }}
        style={{ left: ticksToPixels(clip.start, zoom) }}
        className={`absolute top-1/2 z-[6] grid size-5 -translate-1/2 rotate-45 place-items-center rounded-[5px] shadow-[0_0_0_2px_var(--color-stage)] pointer-coarse:size-6 ${active ? 'bg-gold text-stage' : 'bg-ink text-stage hover:bg-glow'}`}
      >
        <span className="-rotate-45">{active ? <Blend size={12} aria-hidden /> : <Plus size={12} aria-hidden />}</span>
      </button>
    );
  });
}
