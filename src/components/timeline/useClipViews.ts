import { useMemo } from 'react';
import { clipName } from '../../core/operations.ts';
import { hasFile } from '../../core/source.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, selectProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import type { ClipView } from './ClipBlock.tsx';

/** Every clip with what is needed to draw it, by track. */
export function useClipViews(drag: { clipId: string; homeTrackId: string } | null): Map<string, ClipView[]> {
  const project = useStore(editor, selectProject);
  const files = useStore(library, (state) => state.files);
  const peaks = useStore(library, (state) => state.peaks);
  const strips = useStore(library, (state) => state.strips);
  const heldId = drag?.clipId;
  const homeId = drag?.homeTrackId;
  return useMemo(() => {
    const views = new Map<string, ClipView[]>(project.tracks.map((track) => [track.id, []]));
    for (const clip of project.clips) {
      const file = hasFile(clip) ? files[clip.mediaId] : undefined;
      const view: ClipView = {
        clip,
        name: clipName(project, clip),
        missing: hasFile(clip) && !file,
        thumbnailUrl: clip.kind === 'audio' ? null : (file?.thumbnailUrl ?? null),
        strip: clip.kind === 'video' ? strips[clip.mediaId] : undefined,
        peaks: hasFile(clip) ? peaks[clip.mediaId] : undefined,
      };
      // A clip in hand stays in the row where the drag began and is shifted into place.
      // Moving it between rows would recreate its element and break the touch.
      views.get(clip.id === heldId && homeId ? homeId : clip.trackId)?.push(view);
    }
    return views;
  }, [project, files, peaks, strips, heldId, homeId]);
}
