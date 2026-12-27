import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCompact } from '../../hooks/useMediaQuery.ts';
import { useStore } from '../../store/createStore.ts';
import { preferences } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import { Button } from '../ui/controls.tsx';

const STEPS: { target: string; when?: 'compact' | 'wide'; title: string; body: string }[] = [
  { target: 'tools', title: 'Pick a tool', body: 'Add sound, text, captions and more from here. Select a clip and the tools for it appear.' },
  { target: 'timeline', when: 'compact', title: 'Slide through your video', body: 'The white line marks the moment you see above. Slide the clips under it to move through time, and pinch to zoom. Tap a clip to select it, then drag it, or drag its gold ends to trim it.' },
  { target: 'timeline', when: 'wide', title: 'Arrange your video', body: 'Every clip sits on a track. Drag along the ruler to move through time. Tap a clip to select it, then drag it to move it or drag its ends to trim it.' },
  { target: 'properties', title: 'Adjust what you selected', body: 'Size, colour, position and timing are here. With nothing selected, this panel sets the video format.' },
  { target: 'preview', title: 'Check the result', body: 'The preview is drawn from your project as you edit, and exports look the same.' },
  { target: 'export', title: 'Your work stays with you', body: 'Projects save on this device as you go. Nothing is uploaded.' },
];

const find = (target: string) => document.querySelector(`[data-tour="${target}"]`);

function TourSteps() {
  // The phone layout has no permanent properties panel, so skip steps without a target.
  const compact = useCompact();
  const [steps] = useState(() => STEPS.filter((step) => find(step.target) && (!step.when || (step.when === 'compact') === compact)));
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(180);
  const step = steps[index];

  const finish = () => {
    ui.set({ tour: false });
    preferences.set({ tourSeen: true });
  };

  useLayoutEffect(() => {
    const measure = () => {
      setBox(step ? (find(step.target)?.getBoundingClientRect() ?? null) : null);
      if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
    };
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, [step]);

  useEffect(() => cardRef.current?.focus(), [index]);

  if (!step || !box) return null;
  const width = Math.min(320, innerWidth - 24);
  const clamp = (value: number, max: number) => Math.max(12, Math.min(value, max));
  // Beside the target when there is room, otherwise below, above, or on top of it.
  const beside = box.right + width + 24 < innerWidth ? box.right + 12 : box.left - width - 12 > 0 && box.width < 400 ? box.left - width - 12 : null;
  const left = clamp(beside ?? box.left + (box.width - width) / 2, innerWidth - width - 12);
  const below = box.bottom + cardHeight + 24 < innerHeight ? box.bottom + 12 : box.top - cardHeight - 12;
  const top = clamp(beside === null ? below : box.top + 12, innerHeight - cardHeight - 12);
  const last = index === steps.length - 1;

  return (
    <div className="fixed inset-0 z-40">
      <div aria-hidden className="absolute rounded-lg ring-2 ring-gold shadow-[0_0_0_9999px_rgb(0_0_0/0.6)]" style={{ left: box.left + 2, top: box.top + 2, width: box.width - 4, height: box.height - 4 }} />
      <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal aria-labelledby="tour-title" onKeyDown={(event) => event.key === 'Escape' && finish()} className="absolute rounded-lg border border-line bg-panel p-4 outline-none" style={{ left, top, width }}>
        <h2 id="tour-title" className="font-medium">{step.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-dim">{step.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="text-sm text-dim tabular-nums">{index + 1} of {steps.length}</span>
          <span className="flex gap-2">
            {!last && <Button onClick={finish}>Skip</Button>}
            <Button primary onClick={() => (last ? finish() : setIndex(index + 1))}>{last ? 'Start editing' : 'Next'}</Button>
          </span>
        </div>
      </div>
    </div>
  );
}

export function Tour() {
  const open = useStore(ui, (state) => state.tour);
  return open ? <TourSteps /> : null;
}
