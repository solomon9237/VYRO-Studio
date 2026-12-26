import { findClip, isClipLocked } from '../../core/operations.ts';
import { isPicture } from '../../core/source.ts';
import type { PictureClipLike } from '../../core/transitions.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, selectedClipId, selectProject } from '../../store/editor.ts';

/** The selected video or image, for panels that change how it looks. */
export function usePicture(): { clip: PictureClipLike | null; locked: boolean } {
  const project = useStore(editor, selectProject);
  const clip = findClip(project, useStore(editor, selectedClipId));
  if (!clip || !isPicture(clip)) return { clip: null, locked: false };
  return { clip, locked: isClipLocked(project, clip) };
}
