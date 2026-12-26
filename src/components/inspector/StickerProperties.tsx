import { isClipLocked } from '../../core/operations.ts';
import { SHAPES } from '../../engine/stickers.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import type { StickerClip } from '../../types/project.ts';
import { ColorField, Section } from '../ui/controls.tsx';
import { AnimationFold, LockedNote, PositionSection, TimingSection } from './ClipSections.tsx';

export function StickerProperties({ clip }: { clip: StickerClip }) {
  const locked = useStore(editor, (state) => isClipLocked(selectProject(state), clip));
  return (
    <>
      {locked && <LockedNote />}
      {SHAPES[clip.symbol] && (
        <Section title={SHAPES[clip.symbol]?.label ?? 'Shape'}>
          <ColorField label="Colour" value={clip.tint} disabled={locked} onChange={(tint) => actions.updateClip(clip.id, { tint }, `${clip.id}.tint`)} />
        </Section>
      )}
      <AnimationFold clip={clip} locked={locked} />
      <PositionSection clip={clip} locked={locked} />
      <TimingSection clip={clip} locked={locked} />
    </>
  );
}
