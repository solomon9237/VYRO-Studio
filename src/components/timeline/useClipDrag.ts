import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { canHold, findClip, findTrack, isClipLocked, moveClip, trimClip } from '../../core/operations.ts';
import { createId } from '../../core/project.ts';
import { isMainClip, reorderMain, rippleTrim } from '../../core/ripple.ts';
import { snap, snapTargets } from '../../core/snapping.ts';
import { pause, playback } from '../../engine/playback.ts';
import { actions, editor, getProject, selectedClipId } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import type { Clip } from '../../types/project.ts';
import { locate, pixelsToTicks, scrollAtEdges, SNAP_DISTANCE, ticksToPixels } from './geometry.ts';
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
    let moved = false;
    const ripple = preferences.get().closeGaps && isMainClip(base, clip);
    /** How far the timeline is pushed aside to keep a clip's end still while its start is trimmed. */
    let nudge = 0;
    const setNudge = (pixels: number) => {
      nudge = pixels;
      if (surface.content.current) surface.content.current.style.transform = pixels ? `translateX(${pixels}px)` : '';
    };
    let request = 0;
    event.currentTarget.setPointerCapture(pointerId);

    const update = () => {
      const { tick, trackId: overId } = locate(surface, point.x, point.y);
      const wanted = tick + pixelsToTicks(nudge, surface.zoom) - grabbedAt;
      const targets = preferences.get().snapping ? snapTargets(base, playback.get().tick, clip.id) : [];
      const edges = mode === 'move' ? [wanted, wanted + clip.duration] : [wanted];
      const { shift, at } = snap(edges, targets, pixelsToTicks(SNAP_DISTANCE, surface.zoom));
      const to = wanted + shift;

      const over = findTrack(base, overId);
      const trackId = over && canHold(over, clip.kind) ? over.id : clip.trackId;
      if (ripple && mode !== 'move') {
        const next = rippleTrim(base, clip.id, mode, to);
        const placed = findClip(next, clip.id);
        if (mode === 'start' && placed) setNudge(ticksToPixels(clip.duration - placed.duration, surface.zoom));
        actions.drag(next, gesture);
        setDrag({ clipId: clip.id, homeTrackId: clip.trackId, mode, guide: null });
        return;
      }
      if (ripple && trackId === clip.trackId) {
        actions.drag(reorderMain(base, clip.id, wanted), gesture);
        setDrag({ clipId: clip.id, homeTrackId: clip.trackId, mode, guide: null });
        return;
      }
      const next = mode === 'move' ? moveClip(base, clip.id, { trackId, start: to }) : trimClip(base, clip.id, mode, to);
      actions.drag(next, gesture);

      // A neighbour can stop the clip short of the line, so show it only when they really meet.
      const placed = findClip(next, clip.id);
      const meets = placed && at !== null && [placed.start, placed.start + placed.duration].includes(at);
      setDrag({ clipId: clip.id, homeTrackId: clip.trackId, mode, guide: meets ? at : null });
    };

    const tickScroll = () => {
      // Phones report touches more often than the screen is drawn, so changes are made once per frame.
      if (scrollAtEdges(surface, point.x, point.y) || moved) update();
      moved = false;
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
      moved = true;
    };

    const finish = (keep: boolean) => {
      cancelAnimationFrame(request);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('keydown', onKey, true);
      cancel.current = null;
      if (!active) return;
      if (keep && moved) update();
      setNudge(0);
      if (!keep) actions.drag(base, gesture);
      actions.endDrag(base, gesture);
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
