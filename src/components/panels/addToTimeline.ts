import { pause, playback, seek } from '../../engine/playback.ts';
import { actions } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';

/** Adds a file and moves the playhead only if the clip landed somewhere else, so it is always in view. */
export function addToTimeline(assetId: string, overlay = false): void {
  pause();
  const at = playback.get().tick;
  const start = actions.addMedia(at, assetId, overlay);
  if (start !== null && start !== at) seek(start);
  ui.set({ sheet: null, dialog: null });
}
