import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { actions } from '../../store/editor.ts';
import type { AudioClip, Clip, Transform } from '../../types/project.ts';
import { Button, NumberField, Row, Section, Slider } from '../ui/controls.tsx';

const DAY = 86_400;
const CENTRED: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export const LockedNote = () => (
  <p className="border-b border-line px-4 py-3 text-sm text-gold">This track is locked. Unlock it to edit the clip.</p>
);

export function PositionSection({ clip, locked }: { clip: Exclude<Clip, AudioClip>; locked: boolean }) {
  const { transform } = clip;
  // A slider drag shares one gesture name, so it undoes in one step.
  const move = (key: keyof Transform, divide = 1) => (value: number) =>
    actions.updateTransform(clip.id, { [key]: value / divide }, `${clip.id}.${key}`);
  return (
    <Section title="Position">
      <Slider label="Horizontal" value={transform.x * 100} min={-100} max={100} unit="%" disabled={locked} onCommit={move('x', 100)} />
      <Slider label="Vertical" value={transform.y * 100} min={-100} max={100} unit="%" disabled={locked} onCommit={move('y', 100)} />
      <Slider label="Scale" value={transform.scale * 100} min={10} max={400} unit="%" disabled={locked} onCommit={move('scale', 100)} />
      <Slider label="Rotation" value={transform.rotation} min={-180} max={180} unit="°" disabled={locked} onCommit={move('rotation')} />
      <Slider label="Opacity" value={transform.opacity * 100} min={0} max={100} unit="%" disabled={locked} onCommit={move('opacity', 100)} />
      <Button disabled={locked} onClick={() => actions.updateTransform(clip.id, CENTRED)}>Reset position</Button>
    </Section>
  );
}

export function TimingSection({ clip, locked }: { clip: Clip; locked: boolean }) {
  return (
    <Section title="Timing">
      <Row label="Start (seconds)"><NumberField label="Start in seconds" value={toSeconds(clip.start)} min={0} max={DAY} step={0.1} decimals={2} disabled={locked} onCommit={(value) => actions.setTiming(clip.id, { start: value * TICKS_PER_SECOND })} /></Row>
      <Row label="Length (seconds)"><NumberField label="Length in seconds" value={toSeconds(clip.duration)} min={0} max={DAY} step={0.1} decimals={2} disabled={locked} onCommit={(value) => actions.setTiming(clip.id, { duration: value * TICKS_PER_SECOND })} /></Row>
      <p className="text-sm text-dim">Clips on the same track cannot overlap{clip.kind === 'video' || clip.kind === 'audio' ? ', and cannot run longer than their file' : ''}.</p>
    </Section>
  );
}
