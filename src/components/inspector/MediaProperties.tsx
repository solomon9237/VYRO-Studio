import { findAsset, isClipLocked } from '../../core/operations.ts';
import { coverScale } from '../../engine/compositor.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import { ui } from '../../store/ui.ts';
import type { MediaClip } from '../../types/project.ts';
import { Button, Section } from '../ui/controls.tsx';
import { LockedNote, PositionSection, TimingSection } from './ClipSections.tsx';

export function MediaProperties({ clip }: { clip: MediaClip }) {
  const locked = useStore(editor, (state) => isClipLocked(selectProject(state), clip));
  const asset = useStore(editor, (state) => findAsset(selectProject(state), clip.mediaId));
  const canvas = useStore(editor, (state) => selectProject(state).canvas);
  const missing = useStore(library, (state) => !state.files[clip.mediaId]);
  if (!asset) return null;
  const centre = (scale: number) => actions.updateTransform(clip.id, { x: 0, y: 0, rotation: 0, scale });

  return (
    <>
      {locked && <LockedNote />}
      <Section title="File">
        <p className="text-sm break-words text-dim">{asset.name}</p>
        {missing && <p className="text-sm text-danger">This file is not on this device any more. Open its details to choose it again.</p>}
        <Button onClick={() => ui.set({ dialog: 'media', mediaId: asset.id })}>File details</Button>
      </Section>
      {clip.kind !== 'audio' && (
        <>
          <Section title="Size in frame">
            <div className="grid grid-cols-2 gap-2">
              <Button disabled={locked} onClick={() => centre(1)}>Fit</Button>
              <Button disabled={locked} onClick={() => centre(coverScale(asset, canvas.width, canvas.height))}>Fill</Button>
            </div>
            <p className="text-sm text-dim">Fit shows the whole picture. Fill covers the frame and cuts the edges.</p>
          </Section>
          <PositionSection clip={clip} locked={locked} />
        </>
      )}
      <TimingSection clip={clip} locked={locked} />
    </>
  );
}
