import { useEffect, useRef, useState } from 'react';
import { NEUTRAL_COLOR, NO_CROP } from '../../core/source.ts';
import { NO_EFFECTS } from '../../core/visual.ts';
import { FILTERS } from '../../engine/effects/filters.ts';
import { applyLook } from '../../engine/effects/lookPass.ts';
import { useStore } from '../../store/createStore.ts';
import { actions } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import type { FilterId } from '../../types/project.ts';
import { Slider } from '../ui/controls.tsx';
import { LooksWarning } from './LooksWarning.tsx';
import { usePicture } from './usePicture.ts';

/** The clip's own picture with the filter on it, made by the same code that draws the video. */
function Sample({ id, image }: { id: FilterId; image: HTMLImageElement | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !image) return;
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    canvas.width = size.width;
    canvas.height = size.height;
    const look = { color: NEUTRAL_COLOR, filter: { id, strength: 100 }, effects: NO_EFFECTS, crop: NO_CROP };
    canvas.getContext('2d')?.drawImage(applyLook(image, size, 1, look), 0, 0);
  }, [id, image]);
  return <canvas ref={ref} aria-hidden className="aspect-video w-full rounded-md bg-stage object-cover" />;
}

export function FiltersPanel() {
  const { clip, locked } = usePicture();
  const url = useStore(library, (state) => (clip ? state.files[clip.mediaId]?.thumbnailUrl : null));
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) return setImage(null);
    const next = new Image();
    next.onload = () => setImage(next);
    next.src = url;
    return () => { next.onload = null; };
  }, [url]);

  if (!clip) return <p className="text-sm text-dim">Select a video or image clip on the timeline to give it a filter.</p>;
  const { filter } = clip;
  return (
    <div className="space-y-3">
      <LooksWarning />
      <div className="grid grid-cols-2 gap-2 max-lg:grid-cols-3">
        {(Object.keys(FILTERS) as FilterId[]).map((id) => (
          <button key={id} type="button" disabled={locked} aria-pressed={filter.id === id} onClick={() => actions.updateClip(clip.id, { filter: { ...filter, id } })} className={`rounded-md pb-1 text-center text-xs disabled:opacity-50 ${filter.id === id ? 'text-gold ring-2 ring-gold' : 'text-dim hover:text-ink'}`}>
            <Sample id={id} image={image} />
            <span className="mt-1 block">{FILTERS[id].name}</span>
          </button>
        ))}
      </div>
      {filter.id !== 'none' && <Slider label="Strength" value={filter.strength} min={0} max={100} unit="%" disabled={locked} onCommit={(strength) => actions.updateClip(clip.id, { filter: { ...filter, strength } }, `${clip.id}.strength`)} />}
      {locked && <p className="text-sm text-gold">Unlock the track to edit this clip.</p>}
    </div>
  );
}
