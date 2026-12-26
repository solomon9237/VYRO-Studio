import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { isClipLocked } from '../../core/operations.ts';
import { FONTS } from '../../core/fonts.ts';
import type { FontId, Reveal, TextAlign, TextClip } from '../../types/project.ts';
import { Button, ColorField, Fold, OptionalColor, Row, Section, Segmented, Select, Slider, Toggle } from '../ui/controls.tsx';
import { AnimationFold, LockedNote, PositionSection, TimingSection } from './ClipSections.tsx';

const FONT_OPTIONS = Object.entries(FONTS).map(([value, { label }]) => ({ value: value as FontId, label }));
const REVEALS: { value: Reveal; label: string }[] = [
  { value: 'none', label: 'All at once' }, { value: 'type', label: 'Typed out' }, { value: 'words', label: 'One by one' }, { value: 'highlight', label: 'Highlighted' },
];

export function TextProperties({ clip }: { clip: TextClip }) {
  const locked = useStore(editor, (state) => isClipLocked(selectProject(state), clip));

  return (
    <>
      {locked && <LockedNote />}
      <Section title="Text">
        <textarea aria-label="Text" rows={2} disabled={locked} value={clip.text} onChange={(event) => actions.updateText(clip.id, { text: event.target.value }, `${clip.id}.text`)} className="block w-full resize-y rounded-md bg-raised px-2.5 py-2 text-sm" />
        <Row label="Font"><Select<FontId> label="Font" value={clip.font} options={FONT_OPTIONS} disabled={locked} onChange={(font) => actions.updateText(clip.id, { font })} /></Row>
        <Slider label="Size" value={clip.fontSize} min={16} max={400} disabled={locked} onCommit={(fontSize) => actions.updateText(clip.id, { fontSize }, `${clip.id}.size`)} />
        <ColorField label="Colour" value={clip.color} disabled={locked} onChange={(color) => actions.updateText(clip.id, { color }, `${clip.id}.color`)} />
        <Segmented<TextAlign> label="Alignment" value={clip.align} disabled={locked} onChange={(align) => actions.updateText(clip.id, { align })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
        <Toggle label="Bold" checked={clip.bold} disabled={locked} onChange={(bold) => actions.updateText(clip.id, { bold })} />
        <Toggle label="Italic" checked={clip.italic} disabled={locked} onChange={(italic) => actions.updateText(clip.id, { italic })} />
        {clip.caption && <Button disabled={locked} onClick={() => actions.copyCaptionLook(clip.id)}>Use this look for all captions</Button>}
      </Section>
      <Fold title="Style">
        <OptionalColor label="Background" value={clip.background} fallback="#000000" disabled={locked} onChange={(background) => actions.updateText(clip.id, { background }, `${clip.id}.background`)} />
        <OptionalColor label="Outline" value={clip.outline} fallback="#000000" disabled={locked} onChange={(outline) => actions.updateText(clip.id, { outline }, `${clip.id}.outline`)} />
        <Toggle label="Shadow" checked={clip.shadow} disabled={locked} onChange={(shadow) => actions.updateText(clip.id, { shadow })} />
        <Row label="Words"><Select<Reveal> label="Words" value={clip.reveal} options={REVEALS} disabled={locked} onChange={(reveal) => actions.updateText(clip.id, { reveal })} /></Row>
        {clip.reveal === 'highlight' && <ColorField label="Highlight colour" value={clip.accent} disabled={locked} onChange={(accent) => actions.updateText(clip.id, { accent }, `${clip.id}.accent`)} />}
      </Fold>
      <AnimationFold clip={clip} locked={locked} />
      <PositionSection clip={clip} locked={locked} />
      <TimingSection clip={clip} locked={locked} />
    </>
  );
}
