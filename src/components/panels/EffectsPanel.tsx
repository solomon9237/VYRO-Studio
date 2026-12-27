import { NO_EFFECTS } from '../../core/visual.ts';
import { actions } from '../../store/editor.ts';
import type { Effects } from '../../types/project.ts';
import { Button, Slider } from '../ui/controls.tsx';
import { LooksWarning } from './LooksWarning.tsx';
import { usePicture } from './usePicture.ts';

const EFFECTS: [keyof Effects, string][] = [['smooth', 'Smooth skin'], ['blur', 'Blur'], ['sharpen', 'Sharpen'], ['vignette', 'Vignette']];

export function EffectsPanel() {
  const { clip, locked } = usePicture();
  if (!clip) return <p className="text-sm text-dim">Select a video or image clip on the timeline to add effects.</p>;
  return (
    <div className="space-y-3">
      <LooksWarning />
      {EFFECTS.map(([key, label]) => (
        <Slider key={key} label={label} value={clip.effects[key]} min={0} max={100} unit="%" disabled={locked} onCommit={(value) => actions.updateClip(clip.id, { effects: { ...clip.effects, [key]: value } }, `${clip.id}.${key}`)} />
      ))}
      <Button disabled={locked} onClick={() => actions.updateClip(clip.id, { effects: NO_EFFECTS })}>Remove effects</Button>
      {locked && <p className="text-sm text-gold">Unlock the track to edit this clip.</p>}
    </div>
  );
}
