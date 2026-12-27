import { Copy, FoldHorizontal, Magnet, Plus, Scissors, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findClip, isClipLocked, projectDuration } from '../../core/operations.ts';
import { TRACK_LABEL } from '../../core/project.ts';
import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { playback } from '../../engine/playback.ts';
import { MOD, splitAtPlayhead } from '../../hooks/useShortcuts.ts';
import { useSplitReason } from '../../hooks/useSplitReason.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, getProject, selectedClipId, selectedTrackId, selectProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import type { TrackKind } from '../../types/project.ts';
import { IconButton } from '../ui/controls.tsx';
import { clampZoom, MAX_ZOOM, MIN_ZOOM, RULER_HEIGHT, ticksToPixels } from './geometry.ts';
import type { RowBox } from './geometry.ts';
import { Ruler } from './Ruler.tsx';
import { TrackRow } from './TrackRow.tsx';
import { useClipDrag } from './useClipDrag.ts';
import { useClipViews } from './useClipViews.ts';
import { useMediaDrop } from './useMediaDrop.ts';
import { useVisibleRange } from './useVisibleRange.ts';

/** Empty room after the last clip, so there is always somewhere to go. */
const TAIL = 20 * TICKS_PER_SECOND;

const HEADER_WIDTH = 200;
const rowHeight = (kind: TrackKind): number => (kind === 'video' ? 60 : 44);

/** For computers. Phones use TouchTimeline. */
export function Timeline() {
  const project = useStore(editor, selectProject);
  const clipId = useStore(editor, selectedClipId);
  const trackId = useStore(editor, selectedTrackId);
  const zoom = useStore(preferences, (state) => clampZoom(state.pixelsPerSecond));
  const scroller = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  const { tracks } = project;
  const rows = useMemo(() => {
    let top = RULER_HEIGHT;
    return tracks.map((track): RowBox => {
      const row = { trackId: track.id, top, height: rowHeight(track.kind) };
      top += row.height;
      return row;
    });
  }, [tracks]);
  const surface = useMemo(() => ({ scroller, content, origin: HEADER_WIDTH, gutter: HEADER_WIDTH, rows, zoom }), [rows, zoom]);
  const range = useVisibleRange(scroller, HEADER_WIDTH);
  const { drag, begin, justDragged } = useClipDrag(surface);
  const { ghost, dropHandlers } = useMediaDrop(surface);
  const snapping = useStore(preferences, (state) => state.snapping);
  const closeGaps = useStore(preferences, (state) => state.closeGaps);
  const splitReason = useSplitReason();
  const guide = drag?.guide ?? ghost?.guide ?? null;

  const duration = projectDuration(project);
  const contentWidth = Math.max(viewWidth - HEADER_WIDTH, ticksToPixels(Math.max(duration, 40 * TICKS_PER_SECOND) + TAIL, zoom));
  const clipsByTrack = useClipViews(drag);
  const rowOf = (id: string | undefined) => rows.find((row) => row.trackId === id);
  const dragOffset = drag ? (rowOf(findClip(project, drag.clipId)?.trackId)?.top ?? 0) - (rowOf(drag.homeTrackId)?.top ?? 0) : 0;
  const ghostRow = ghost && rowOf(ghost.trackId);
  const clip = findClip(project, clipId);
  const blocked = !clip ? 'Select a clip first' : isClipLocked(project, clip) && 'Unlock the track to edit this clip';

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setViewWidth(box.clientWidth));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Moves the playhead without re-rendering, and turns the page when playback runs off screen.
  useLayoutEffect(() => {
    const place = () => {
      const box = scroller.current;
      if (!box || !playhead.current) return;
      const x = ticksToPixels(playback.get().tick, zoom);
      playhead.current.style.transform = `translateX(${x}px)`;
      const view = box.clientWidth - HEADER_WIDTH;
      if (playback.get().playing && (x > box.scrollLeft + view - 24 || x < box.scrollLeft)) box.scrollLeft = x - 24;
    };
    place();
    return playback.subscribe(place);
  }, [zoom]);

  /** Keeps the playhead still on screen while the scale changes around it. */
  const setZoom = useCallback((next: number) => {
    const box = scroller.current;
    const before = clampZoom(preferences.get().pixelsPerSecond);
    const after = clampZoom(next);
    if (!box || after === before) return;
    const tick = playback.get().tick;
    const offset = ticksToPixels(tick, before) - box.scrollLeft;
    const visible = offset >= 0 && offset <= box.clientWidth - HEADER_WIDTH;
    preferences.set({ pixelsPerSecond: after });
    requestAnimationFrame(() => {
      box.scrollLeft = visible ? ticksToPixels(tick, after) - offset : (box.scrollLeft * after) / before;
    });
  }, []);

  // Added by hand because React's wheel listeners cannot stop the browser zooming the page.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(preferences.get().pixelsPerSecond * Math.exp(-event.deltaY / 300));
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [setZoom]);

  const fit = () => {
    const seconds = toSeconds(projectDuration(getProject()));
    if (seconds) setZoom((viewWidth - HEADER_WIDTH - 40) / seconds);
    requestAnimationFrame(() => scroller.current?.scrollTo({ left: 0 }));
  };

  return (
    <section aria-label="Timeline" data-tour="timeline" className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 px-2 pointer-coarse:h-11">
        <label data-tip="Add track" className="relative flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-dim focus-within:outline-2 focus-within:outline-gold hover:bg-hover hover:text-ink">
          <Plus size={16} aria-hidden />
          Track
          <select aria-label="Add track" value="" onChange={(event) => { actions.addTrack(event.target.value as TrackKind); event.target.blur(); }} className="absolute inset-0 w-full opacity-0">
            <option value="" disabled>Add track</option>
            {Object.entries(TRACK_LABEL).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
        </label>
        <IconButton icon={Scissors} label="Split clip" shortcut="S" onClick={splitAtPlayhead} disabledReason={splitReason} />
        <IconButton icon={Copy} label="Duplicate clip" shortcut={`${MOD}D`} onClick={() => clipId && actions.duplicateClip(clipId)} disabledReason={blocked} />
        <IconButton icon={Trash2} label="Delete clip" shortcut="Delete" onClick={() => clipId && actions.removeClip(clipId)} disabledReason={blocked} />
        <IconButton icon={Magnet} label={snapping ? 'Snapping is on' : 'Snapping is off'} shortcut="N" pressed={snapping} onClick={() => preferences.set({ snapping: !snapping })} />
        <IconButton icon={FoldHorizontal} label={closeGaps ? 'Gaps close by themselves' : 'Gaps stay open'} pressed={closeGaps} onClick={() => preferences.set({ closeGaps: !closeGaps })} />
        <div className="flex-1" />
        <IconButton icon={ZoomOut} label="Zoom out" onClick={() => setZoom(zoom / 1.4)} disabledReason={zoom <= MIN_ZOOM && 'Fully zoomed out'} />
        <input type="range" aria-label="Timeline zoom" min={Math.log(MIN_ZOOM)} max={Math.log(MAX_ZOOM)} step={0.01} value={Math.log(zoom)} onChange={(event) => setZoom(Math.exp(event.target.valueAsNumber))} className="w-28" />
        <IconButton icon={ZoomIn} label="Zoom in" onClick={() => setZoom(zoom * 1.4)} disabledReason={zoom >= MAX_ZOOM && 'Fully zoomed in'} />
        <button type="button" onClick={fit} aria-disabled={duration === 0 || undefined} data-tip={duration === 0 ? 'Add something to the timeline first' : 'Fit whole project'} className={`h-8 rounded-md px-2.5 text-sm ${duration === 0 ? 'text-dim/40' : 'text-dim hover:bg-hover hover:text-ink'}`}>Fit</button>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto border-t border-line bg-stage scrollbar-thin">
        <div ref={content} className="relative" style={{ width: HEADER_WIDTH + contentWidth }} {...dropHandlers}>
          <div className="sticky top-0 z-30 flex">
            <div style={{ width: HEADER_WIDTH }} className="sticky left-0 z-10 shrink-0 border-r border-line bg-panel" />
            <Ruler scroller={scroller} origin={HEADER_WIDTH} gutter={HEADER_WIDTH} width={contentWidth} zoom={zoom} scrub />
          </div>
          {project.tracks.map((track) => (
            <TrackRow key={track.id} track={track} clips={clipsByTrack.get(track.id) ?? []} selectedClip={clipId} selected={track.id === trackId} zoom={zoom} range={range} height={rowHeight(track.kind)} headerWidth={HEADER_WIDTH} contentWidth={contentWidth} onGrab={begin} justDragged={justDragged} dragMode={drag?.mode ?? null} dragOffset={dragOffset} />
          ))}
          {ghost && ghostRow && <div aria-hidden className="pointer-events-none absolute z-10 rounded-[5px] border-2 border-gold bg-gold/25" style={{ left: HEADER_WIDTH + ticksToPixels(ghost.start, zoom), width: ticksToPixels(ghost.duration, zoom), top: ghostRow.top + 3, height: ghostRow.height - 6 }} />}
          {guide !== null && <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-10 -ml-px w-0.5 bg-glow" style={{ left: HEADER_WIDTH + ticksToPixels(guide, zoom) }} />}
          <div ref={playhead} aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-10 -ml-px w-0.5 bg-gold" style={{ left: HEADER_WIDTH }} />
        </div>
      </div>
    </section>
  );
}
