import { Copy, Magnet, Plus, Scissors, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clipName, findClip, isClipLocked, projectDuration } from '../../core/operations.ts';
import { hasFile } from '../../core/source.ts';
import { TRACK_LABEL } from '../../core/project.ts';
import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { playback } from '../../engine/playback.ts';
import { MOD, splitAtPlayhead } from '../../hooks/useShortcuts.ts';
import { useSplitReason } from '../../hooks/useSplitReason.ts';
import { useStore } from '../../store/createStore.ts';
import { library } from '../../store/library.ts';
import { actions, editor, getProject, selectedClipId, selectedTrackId, selectProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import type { Clip, TrackKind } from '../../types/project.ts';
import { IconButton } from '../ui/controls.tsx';
import { clampZoom, MAX_ZOOM, MIN_ZOOM, RULER_HEIGHT, ticksToPixels, TRACK_HEIGHT } from './geometry.ts';
import { Ruler } from './Ruler.tsx';
import { TrackRow } from './TrackRow.tsx';
import type { ClipView } from './ClipBlock.tsx';
import { useClipDrag } from './useClipDrag.ts';
import { useMediaDrop } from './useMediaDrop.ts';

/** Empty room after the last clip, so there is always somewhere to go. */
const TAIL = 20 * TICKS_PER_SECOND;

export function Timeline({ compact }: { compact: boolean }) {
  const project = useStore(editor, selectProject);
  const clipId = useStore(editor, selectedClipId);
  const trackId = useStore(editor, selectedTrackId);
  const files = useStore(library, (state) => state.files);
  const peaks = useStore(library, (state) => state.peaks);
  const zoom = useStore(preferences, (state) => clampZoom(state.pixelsPerSecond));
  const scroller = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(0);
  const headerWidth = compact ? 60 : 200;
  const content = useRef<HTMLDivElement>(null);
  const surface = useMemo(() => ({ scroller, content, headerWidth, zoom }), [headerWidth, zoom]);
  const { drag, begin, justDragged } = useClipDrag(surface);
  const { ghost, dropHandlers } = useMediaDrop(surface);
  const snapping = useStore(preferences, (state) => state.snapping);
  const splitReason = useSplitReason();
  const guide = drag?.guide ?? ghost?.guide ?? null;

  const duration = projectDuration(project);
  const contentWidth = Math.max(viewWidth - headerWidth, ticksToPixels(Math.max(duration, 40 * TICKS_PER_SECOND) + TAIL, zoom));
  const clipsByTrack = useMemo(() => {
    const view = (clip: Clip): ClipView => {
      const file = hasFile(clip) ? files[clip.mediaId] : undefined;
      return { clip, name: clipName(project, clip), missing: hasFile(clip) && !file, thumbnailUrl: clip.kind === 'audio' ? null : (file?.thumbnailUrl ?? null), peaks: hasFile(clip) ? peaks[clip.mediaId] : undefined };
    };
    // A clip in hand stays in the row where the drag began and is shifted into place.
    // Moving it between rows would recreate its element and break the touch.
    const rowOf = (clip: Clip) => (clip.id === drag?.clipId ? drag.homeTrackId : clip.trackId);
    return new Map(project.tracks.map((track) => [track.id, project.clips.filter((clip) => rowOf(clip) === track.id).map(view)]));
  }, [project, files, peaks, drag?.clipId, drag?.homeTrackId]);
  const rowIndex = (id: string | undefined) => project.tracks.findIndex((track) => track.id === id);
  const dragRows = drag ? rowIndex(findClip(project, drag.clipId)?.trackId) - rowIndex(drag.homeTrackId) : 0;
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
      const view = box.clientWidth - headerWidth;
      if (playback.get().playing && (x > box.scrollLeft + view - 24 || x < box.scrollLeft)) box.scrollLeft = x - 24;
    };
    place();
    return playback.subscribe(place);
  }, [zoom, headerWidth]);

  /** Keeps the playhead still on screen while the scale changes around it. */
  const setZoom = useCallback((next: number) => {
    const box = scroller.current;
    const before = clampZoom(preferences.get().pixelsPerSecond);
    const after = clampZoom(next);
    if (!box || after === before) return;
    const tick = playback.get().tick;
    const offset = ticksToPixels(tick, before) - box.scrollLeft;
    const visible = offset >= 0 && offset <= box.clientWidth - headerWidth;
    preferences.set({ pixelsPerSecond: after });
    requestAnimationFrame(() => {
      box.scrollLeft = visible ? ticksToPixels(tick, after) - offset : (box.scrollLeft * after) / before;
    });
  }, [headerWidth]);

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
    if (seconds) setZoom((viewWidth - headerWidth - 40) / seconds);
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
        {!compact && <IconButton icon={Scissors} label="Split clip" shortcut="S" onClick={splitAtPlayhead} disabledReason={splitReason} />}
        {!compact && <IconButton icon={Copy} label="Duplicate clip" shortcut={`${MOD}D`} onClick={() => clipId && actions.duplicateClip(clipId)} disabledReason={blocked} />}
        {!compact && <IconButton icon={Trash2} label="Delete clip" shortcut="Delete" onClick={() => clipId && actions.removeClip(clipId)} disabledReason={blocked} />}
        <IconButton icon={Magnet} label={snapping ? 'Snapping is on' : 'Snapping is off'} shortcut={compact ? undefined : 'N'} pressed={snapping} onClick={() => preferences.set({ snapping: !snapping })} />
        <div className="flex-1" />
        <IconButton icon={ZoomOut} label="Zoom out" onClick={() => setZoom(zoom / 1.4)} disabledReason={zoom <= MIN_ZOOM && 'Fully zoomed out'} />
        {!compact && <input type="range" aria-label="Timeline zoom" min={Math.log(MIN_ZOOM)} max={Math.log(MAX_ZOOM)} step={0.01} value={Math.log(zoom)} onChange={(event) => setZoom(Math.exp(event.target.valueAsNumber))} className="w-28" />}
        <IconButton icon={ZoomIn} label="Zoom in" onClick={() => setZoom(zoom * 1.4)} disabledReason={zoom >= MAX_ZOOM && 'Fully zoomed in'} />
        <button type="button" onClick={fit} aria-disabled={duration === 0 || undefined} data-tip={duration === 0 ? 'Add something to the timeline first' : 'Fit whole project'} className={`h-8 rounded-md px-2.5 text-sm ${duration === 0 ? 'text-dim/40' : 'text-dim hover:bg-hover hover:text-ink'}`}>Fit</button>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto border-t border-line bg-stage scrollbar-thin">
        <div ref={content} className="relative" style={{ width: headerWidth + contentWidth }} {...dropHandlers}>
          <div className="sticky top-0 z-30 flex">
            <div style={{ width: headerWidth }} className="sticky left-0 z-10 shrink-0 border-r border-line bg-panel" />
            <Ruler scroller={scroller} headerWidth={headerWidth} contentWidth={contentWidth} zoom={zoom} />
          </div>
          {project.tracks.map((track) => (
            <TrackRow key={track.id} track={track} clips={clipsByTrack.get(track.id) ?? []} selectedClip={clipId} selected={track.id === trackId} zoom={zoom} headerWidth={headerWidth} contentWidth={contentWidth} compact={compact} onGrab={begin} justDragged={justDragged} dragMode={drag?.mode ?? null} dragOffset={dragRows * TRACK_HEIGHT} />
          ))}
          {ghost && <div aria-hidden className="pointer-events-none absolute z-10 rounded-[5px] border-2 border-gold bg-gold/25" style={{ left: headerWidth + ticksToPixels(ghost.start, zoom), width: ticksToPixels(ghost.duration, zoom), top: RULER_HEIGHT + rowIndex(ghost.trackId) * TRACK_HEIGHT + 6, height: TRACK_HEIGHT - 11 }} />}
          {guide !== null && <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-10 -ml-px w-0.5 bg-glow" style={{ left: headerWidth + ticksToPixels(guide, zoom) }} />}
          <div ref={playhead} aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-10 -ml-px w-0.5 bg-gold" style={{ left: headerWidth }} />
        </div>
      </div>
    </section>
  );
}
