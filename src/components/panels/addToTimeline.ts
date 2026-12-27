import { mainEnd } from '../../core/operations.ts';
import { ASPECTS } from '../../core/project.ts';
import { pause, playback, seek } from '../../engine/playback.ts';
import { actions, getProject } from '../../store/editor.ts';
import { importFiles, library } from '../../store/library.ts';
import { openPanel, ui } from '../../store/ui.ts';

/** Adds a file and moves the playhead only if the clip landed somewhere else, so it is always in view. */
export function addToTimeline(assetId: string, overlay = false): void {
  pause();
  const at = playback.get().tick;
  const start = actions.addMedia(at, assetId, overlay);
  if (start !== null && start !== at) seek(start);
  ui.set({ sheet: null, dialog: null });
}

/** `end` continues the main video. `overlay` goes in front, at the playhead. */
type Place = 'end' | 'overlay';

/** Opens files and puts them straight on the timeline, in the order they were chosen. */
export async function importAndAdd(files: File[], place: Place): Promise<void> {
  const home = getProject().id;
  let first: number | null = null;
  pause();
  await importFiles(files, (id) => {
    const project = getProject();
    const sound = project.media.find((asset) => asset.id === id)?.kind === 'audio';
    const at = place === 'end' && !sound ? mainEnd(project) : playback.get().tick;
    const start = actions.addMedia(at, id, place === 'overlay');
    if (first === null && start !== null) {
      first = start;
      seek(start);
    }
  });
  // Problems are explained in the media panel.
  if (getProject().id === home && library.get().problems.length > 0) openPanel('media');
}

/** Gives a new project the shape of its first video or image. */
export function matchFormat(): void {
  const picture = getProject().media.find((asset) => asset.kind !== 'audio' && asset.height > 0);
  if (!picture) return;
  const shape = Math.log(picture.width / picture.height);
  const distance = ({ width, height }: { width: number; height: number }) => Math.abs(Math.log(width / height) - shape);
  const { id, width, height } = [...ASPECTS].sort((a, b) => distance(a) - distance(b))[0]!;
  actions.setCanvas({ aspect: id, width, height });
}
