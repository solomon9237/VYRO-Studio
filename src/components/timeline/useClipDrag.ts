import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { canHold, findClip, isClipLocked, moveClip, trimClip } from '../../core/operations.ts';
import { createId } from '../../core/project.ts';
import { snap, snapTargets } from '../../core/snapping.ts';
import { pause, playback } from '../../engine/playback.ts';
import { actions, editor, getProject, selectedClipId } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import type { Clip } from '../../types/project.ts';
import { locate, pixelsToTicks, scrollAtEdges, SNAP_DISTANCE } from './geometry.ts';
import type { Surface } from './geometry.ts';

export type DragMode = 'move' | 'start' | 'end';
export type Grab = (event: ReactPointerEvent<HTMLElement>, clip: Clip, mode: DragMode) => void;

interface Drag {
  clipId: string;
  homeTrackId: string;
  mode: DragMode;
  /** Where to draw the snapping line. */
  guide: number | null;
}

const CLICK_SLOP = 4;

/**
 * Moving and trimming clips. Every step is worked out from the project as it was
 * when the drag began, so clips it passes over are never left changed.
 */
export function useClipDrag(surface: Surface) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const endedAt = useRef(0);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const begin = useCallback<Grab>((event, clip, mode) => {
    if (event.button !== 0 || cancel.current) return;
    const base = getProject();
    if (isClipLocked(base, clip)) return;
    // On touch, a swipe over an unselected clip scrolls the timeline. Tap first, then drag.
    if (event.pointerType === 'touch' && selectedClipId(editor.get()) !== clip.id) return;

    const { pointerId } = event;
    const gesture = createId();
    const origin = { x: event.clientX, y: event.clientY };
    const point = { ...origin };
    const edge = mode === 'end' ? clip.start + clip.duration : clip.start;
    const grabbedAt = locate(surface, origin.x, origin.y).tick - edge;
    let active = false;
    let request = 0;
    event.currentTarget.setPointerCapture(pointerId);

    const update = () => {
      const { tick, row } = locate(surface, point.x, point.y);
      const wanted = tick - grabbedAt;
      const targets = preferences.get().snapping ? snapTargets(base, playback.get().tick, clip.id) : [];
      const edges = mode === 'move' ? [wanted, wanted + clip.duration] : [wanted];
      const { shift, at } = snap(edges, targets, pixelsToTicks(SNAP_DISTANCE, surface.zoom));
      const to = wanted + shift;

      const over = base.tracks[row];
      const trackId = over && canHold(over, clip.kind) ? over.id : clip.trackId;
      const next = mode === 'move' ? moveClip(base, clip.id, { trackId, start: to }) : trimClip(base, clip.id, mode, to);
      actions.drag(next, gesture);

      // A neighbour can stop the clip short of the line, so show it only when they really meet.
      const placed = findClip(next, clip.id);
      const meets = placed && at !== null && [placed.start, placed.start + placed.duration].includes(at);
      setDrag({ clipId: clip.id, homeTrackId: clip.trackId, mode, guide: meets ? at : null });
    };

    const tickScroll = () => {
      if (scrollAtEdges(surface, point.x, point.y)) update();
      request = requestAnimationFrame(tickScroll);
    };

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      point.x = move.clientX;
      point.y = move.clientY;
      if (!active) {
        if (Math.hypot(point.x - origin.x, point.y - origin.y) < CLICK_SLOP) return;
        active = true;
        pause();
        actions.select({ type: 'clip', id: clip.id });
        request = requestAnimationFrame(tickScroll);
      }
      update();
    };

    const finish = (keep: boolean) => {
      cancelAnimationFrame(request);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('keydown', onKey, true);
      cancel.current = null;
      if (!active) return;
      if (!keep) actions.drag(base, gesture);
      actions.endDrag();
      endedAt.current = performance.now();
      setDrag(null);
    };
    const onUp = (up: PointerEvent) => up.pointerId === pointerId && finish(true);
    const onCancel = (lost: PointerEvent) => lost.pointerId === pointerId && finish(false);
    const onKey = (key: KeyboardEvent) => {
      // Shortcuts would change the project underneath the drag. Escape puts everything back.
      key.preventDefault();
      key.stopPropagation();
      if (key.key === 'Escape') finish(false);
    };

    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    addEventListener('keydown', onKey, true);
    cancel.current = () => finish(false);
  }, [surface]);

  /** The browser sends a click after a drag, which must not count as a tap on the timeline. */
  const justDragged = useCallback(() => performance.now() - endedAt.current < 100, []);

  return { drag, begin, justDragged };
}
