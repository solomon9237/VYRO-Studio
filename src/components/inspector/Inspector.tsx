import { findClip, findTrack } from '../../core/operations.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, selectedClipId, selectedTrackId, selectProject } from '../../store/editor.ts';
import { MediaProperties } from './MediaProperties.tsx';
import { ProjectProperties } from './ProjectProperties.tsx';
import { StickerProperties } from './StickerProperties.tsx';
import { TextProperties } from './TextProperties.tsx';
import { TrackProperties } from './TrackProperties.tsx';

/** Shows the selected clip or track, or the canvas when nothing is selected. */
export function Inspector() {
  const clip = useStore(editor, (state) => findClip(selectProject(state), selectedClipId(state)));
  const track = useStore(editor, (state) => findTrack(selectProject(state), selectedTrackId(state)));
  if (clip?.kind === 'sticker') return <StickerProperties key={clip.id} clip={clip} />;
  if (clip && clip.kind !== 'text') return <MediaProperties key={clip.id} clip={clip} />;
  if (clip) return <TextProperties key={clip.id} clip={clip} />;
  if (track) return <TrackProperties key={track.id} track={track} />;
  return <ProjectProperties />;
}
