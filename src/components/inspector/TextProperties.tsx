import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { isClipLocked } from '../../core/operations.ts';
import type { TextAlign, TextClip } from '../../types/project.ts';
import { ColorField, Section, Segmented, Slider, Toggle } from '../ui/controls.tsx';
import { LockedNote, PositionSection, TimingSection } from './ClipSections.tsx';

export function TextProperties({ clip }: { clip: TextClip }) {
  const locked = useStore(editor, (state) => isClipLocked(selectProject(state), clip));

  return (
    <>
      {locked && <LockedNote />}
      <Section title="Text">
        <textarea aria-label="Text" rows={2} disabled={locked} value={clip.text} onChange={(event) => actions.updateText(clip.id, { text: event.target.value }, `${clip.id}.text`)} className="block w-full resize-y rounded-md bg-raised px-2.5 py-2 text-sm" />
        <Slider label="Size" value={clip.fontSize} min={16} max={400} disabled={locked} onCommit={(fontSize) => actions.updateText(clip.id, { fontSize }, `${clip.id}.size`)} />
        <ColorField label="Colour" value={clip.color} disabled={locked} onChange={(color) => actions.updateText(clip.id, { color }, `${clip.id}.color`)} />
        <Segmented<TextAlign> label="Alignment" value={clip.align} disabled={locked} onChange={(align) => actions.updateText(clip.id, { align })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
        <Toggle label="Bold" checked={clip.bold} disabled={locked} onChange={(bold) => actions.updateText(clip.id, { bold })} />
        <Toggle label="Italic" checked={clip.italic} disabled={locked} onChange={(italic) => actions.updateText(clip.id, { italic })} />
      </Section>
      <PositionSection clip={clip} locked={locked} />
      <TimingSection clip={clip} locked={locked} />
    </>
  );
}
