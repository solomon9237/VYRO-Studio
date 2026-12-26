import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { isClipLocked } from '../../core/operations.ts';
import type { TextAlign, TextClip, Transform } from '../../types/project.ts';
import { Button, ColorField, NumberField, Row, Section, Segmented, Slider, Toggle } from '../ui/controls.tsx';

const DAY = 86_400;
const CENTRED: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export function TextProperties({ clip }: { clip: TextClip }) {
  const locked = useStore(editor, (state) => isClipLocked(selectProject(state), clip));
  const { transform } = clip;
  // A slider drag shares one gesture name, so it undoes in one step.
  const move = (key: keyof Transform, divide = 1) => (value: number) =>
    actions.updateTransform(clip.id, { [key]: value / divide }, `${clip.id}.${key}`);


  return (
    <>
      {locked && <p className="border-b border-line px-4 py-3 text-sm text-gold">This track is locked. Unlock it to edit the clip.</p>}
      <Section title="Text">
        <textarea aria-label="Text" rows={2} disabled={locked} value={clip.text} onChange={(event) => actions.updateClip(clip.id, { text: event.target.value }, `${clip.id}.text`)} className="block w-full resize-y rounded-md bg-raised px-2.5 py-2 text-sm" />
        <Slider label="Size" value={clip.fontSize} min={16} max={400} disabled={locked} onCommit={(fontSize) => actions.updateClip(clip.id, { fontSize }, `${clip.id}.size`)} />
        <ColorField label="Colour" value={clip.color} disabled={locked} onChange={(color) => actions.updateClip(clip.id, { color }, `${clip.id}.color`)} />
        <Segmented<TextAlign> label="Alignment" value={clip.align} disabled={locked} onChange={(align) => actions.updateClip(clip.id, { align })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
        <Toggle label="Bold" checked={clip.bold} disabled={locked} onChange={(bold) => actions.updateClip(clip.id, { bold })} />
        <Toggle label="Italic" checked={clip.italic} disabled={locked} onChange={(italic) => actions.updateClip(clip.id, { italic })} />
      </Section>
      <Section title="Position">
        <Slider label="Horizontal" value={transform.x * 100} min={-100} max={100} unit="%" disabled={locked} onCommit={move('x', 100)} />
        <Slider label="Vertical" value={transform.y * 100} min={-100} max={100} unit="%" disabled={locked} onCommit={move('y', 100)} />
        <Slider label="Scale" value={transform.scale * 100} min={10} max={400} unit="%" disabled={locked} onCommit={move('scale', 100)} />
        <Slider label="Rotation" value={transform.rotation} min={-180} max={180} unit="°" disabled={locked} onCommit={move('rotation')} />
        <Slider label="Opacity" value={transform.opacity * 100} min={0} max={100} unit="%" disabled={locked} onCommit={move('opacity', 100)} />
        <Button disabled={locked} onClick={() => actions.updateTransform(clip.id, CENTRED)}>Reset position</Button>
      </Section>
      <Section title="Timing">
        <Row label="Start (seconds)"><NumberField label="Start in seconds" value={toSeconds(clip.start)} min={0} max={DAY} step={0.1} decimals={2} disabled={locked} onCommit={(value) => actions.setTiming(clip.id, { start: value * TICKS_PER_SECOND })} /></Row>
        <Row label="Length (seconds)"><NumberField label="Length in seconds" value={toSeconds(clip.duration)} min={0} max={DAY} step={0.1} decimals={2} disabled={locked} onCommit={(value) => actions.setTiming(clip.id, { duration: value * TICKS_PER_SECOND })} /></Row>
        <p className="text-sm text-dim">Clips on the same track cannot overlap.</p>
      </Section>
    </>
  );
}
