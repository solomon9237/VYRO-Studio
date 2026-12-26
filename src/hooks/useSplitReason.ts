import { splitTarget } from '../core/operations.ts';
import { playback } from '../engine/playback.ts';
import { useStore } from '../store/createStore.ts';
import { editor, selectedClipId, selectProject } from '../store/editor.ts';

/** Why a split is not possible now, or false when it is. Re-renders only when the answer changes. */
export function useSplitReason(): string | false {
  const project = useStore(editor, selectProject);
  const selected = useStore(editor, selectedClipId);
  return useStore(playback, ({ tick }) => {
    const target = splitTarget(project, selected, tick);
    return 'reason' in target ? target.reason : false;
  });
}
