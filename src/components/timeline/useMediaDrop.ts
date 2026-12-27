import { useState } from 'react';
import type { DragEvent } from 'react';
import { assetClipTicks, dropMediaClip, findAsset, findClip, findTrack } from '../../core/operations.ts';
import { snap, snapTargets } from '../../core/snapping.ts';
import { pause, playback } from '../../engine/playback.ts';
import { actions, getProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import { locate, pixelsToTicks, SNAP_DISTANCE } from './geometry.ts';
import type { Surface } from './geometry.ts';
import { dragMedia } from './mediaDrag.ts';

interface Ghost {
  trackId: string;
  start: number;
  duration: number;
  guide: number | null;
}

/** Dropping library files on a track, with an outline showing where the clip will land. */
export function useMediaDrop(surface: Surface) {
  const [ghost, setGhost] = useState<Ghost | null>(null);

  const placeFor = (event: DragEvent): Ghost | null => {
    const project = getProject();
    const id = dragMedia.current();
    const asset = id ? findAsset(project, id) : undefined;
    const { tick, trackId } = locate(surface, event.clientX, event.clientY);
    const track = findTrack(project, trackId);
    if (!asset || !track) return null;
    const duration = assetClipTicks(project, asset);
    const targets = preferences.get().snapping ? snapTargets(project, playback.get().tick, null) : [];
    const { shift, at } = snap([tick, tick + duration], targets, pixelsToTicks(SNAP_DISTANCE, surface.zoom));
    const result = dropMediaClip(project, asset.id, track.id, tick + shift);
    const clip = result && findClip(result.project, result.clipId);
    if (!clip) return null;
    const meets = at !== null && [clip.start, clip.start + clip.duration].includes(at);
    return { trackId: track.id, start: clip.start, duration, guide: meets ? at : null };
  };

  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (!dragMedia.current()) return;
      const place = placeFor(event);
      // Without preventDefault the browser shows that this track will not take the file.
      if (place) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
      setGhost(place);
    },
    onDragLeave: (event: DragEvent) => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setGhost(null);
    },
    onDrop: (event: DragEvent) => {
      const place = placeFor(event);
      const id = dragMedia.current();
      setGhost(null);
      if (!place || !id) return;
      event.preventDefault();
      pause();
      actions.dropMedia(id, place.trackId, place.start);
    },
  };
  return { ghost, dropHandlers };
}
