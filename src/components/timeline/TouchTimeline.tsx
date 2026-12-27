import { AudioLines, EyeOff, Film, FoldHorizontal, Layers, Lock, Plus, Type, Volume2, VolumeX, ZoomIn, ZoomOut } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findClip, projectDuration } from '../../core/operations.ts';
import { mainTrack } from '../../core/ripple.ts';
import { ticksPerFrame } from '../../core/time.ts';
import { pause, playback, seek } from '../../engine/playback.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, getProject, selectedClipId, selectProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import { openPanel, openProperties } from '../../store/ui.ts';
import type { Project, Track, TrackKind } from '../../types/project.ts';
import { ACCEPT_ALL, FilePicker } from '../panels/ImportButton.tsx';
import { importAndAdd } from '../panels/addToTimeline.ts';
import { IconButton } from '../ui/controls.tsx';
import { CLIP_INSET, ClipBlock } from './ClipBlock.tsx';
import { Cuts } from './Cuts.tsx';
import { clampZoom, MAX_ZOOM, MIN_ZOOM, pixelsToTicks, RULER_HEIGHT, ticksToPixels } from './geometry.ts';
import type { RowBox } from './geometry.ts';
import { Ruler } from './Ruler.tsx';
import { useClipDrag } from './useClipDrag.ts';
import { useClipViews } from './useClipViews.ts';
import { useVisibleRange } from './useVisibleRange.ts';

const ICON: Record<TrackKind, LucideIcon> = { text: Type, overlay: Layers, video: Film, audio: AudioLines };
const MAIN_HEIGHT = 62;
const ROW_HEIGHT = 40;
const SHOWN_ORDER: TrackKind[] = ['video', 'overlay', 'text', 'audio'];

/** The main video first, then everything laid over it. Empty tracks stay out of sight. */
function shownTracks(project: Project): Track[] {
  const main = mainTrack(project);
  const used = new Set(project.clips.map((clip) => clip.trackId));
  const others = project.tracks.filter((track) => track !== main && used.has(track.id));
  others.sort((a, b) => SHOWN_ORDER.indexOf(a.kind) - SHOWN_ORDER.indexOf(b.kind));
  return main ? [main, ...others] : others;
}

function layOut(project: Project): RowBox[] {
  const main = mainTrack(project);
  let top = RULER_HEIGHT;
  return shownTracks(project).map((track) => {
    const row = { trackId: track.id, top, height: track === main ? MAIN_HEIGHT : ROW_HEIGHT };
    top += row.height;
    return row;
  });
}

/** An empty row that says what goes there and adds it when tapped. */
function Invitation({ icon: Icon, label, left, top, onClick }: { icon: LucideIcon; label: string; left: number; top: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ left, top: top + CLIP_INSET, height: ROW_HEIGHT - CLIP_INSET * 2 }} className="absolute right-3 flex min-w-40 items-center rounded-md bg-raised/70 px-3 text-sm text-dim active:bg-hover">
      {/* Stays in view while the row slides past. */}
      <span className="sticky left-3 flex items-center gap-2"><Icon size={15} aria-hidden />{label}</span>
    </button>
  );
}

/**
 * For phones. The playhead stays in the middle and the timeline slides under it, so
 * moving through time and scrolling are the same gesture and never need precise aim.
 */
export function TouchTimeline() {
  const project = useStore(editor, selectProject);
  const clipId = useStore(editor, selectedClipId);
  const zoom = useStore(preferences, (state) => clampZoom(state.pixelsPerSecond));
  const closeGaps = useStore(preferences, (state) => state.closeGaps);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(0);
  /** Half the view, so that time zero can reach the middle. */
  const origin = Math.round(viewWidth / 2);

  const liveRows = useMemo(() => layOut(project), [project]);
  const surface = useMemo(() => ({ scroller, content, origin, gutter: 0, rows: liveRows, zoom }), [origin, liveRows, zoom]);
  const { drag, begin, justDragged } = useClipDrag(surface);
  // A track that empties during a drag must not vanish and move the others.
  const keptRows = useRef(liveRows);
  if (!drag) keptRows.current = liveRows;
  const rows = keptRows.current;
  const clipsByTrack = useClipViews(drag);
  const range = useVisibleRange(scroller, origin);

  const duration = projectDuration(project);
  const length = ticksToPixels(duration, zoom);
  const main = mainTrack(project);
  const isEmpty = !project.clips.some((clip) => clip.trackId === main?.id);
  const bottom = rows.reduce((low, row) => Math.max(low, row.top + row.height), RULER_HEIGHT);
  const hasSound = project.clips.some((clip) => clip.kind === 'audio');
  const hasText = project.clips.some((clip) => clip.kind === 'text');
  const rowOf = (id: string | undefined) => rows.find((row) => row.trackId === id);
  const dragOffset = drag ? (rowOf(findClip(project, drag.clipId)?.trackId)?.top ?? 0) - (rowOf(drag.homeTrackId)?.top ?? 0) : 0;

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setViewWidth(box.clientWidth));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const dragging = useRef(false);
  dragging.current = drag !== null;
  /** True while a scroll is setting the time, so that the time does not set the scroll back. */
  const following = useRef(false);

  const followScroll = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    if (addButton.current) addButton.current.style.transform = `translateY(${-box.scrollTop}px)`;
    // While playing, the scroll comes from the playhead. Touching the timeline pauses first.
    if (dragging.current || playback.get().playing) return;
    const { frameRate } = getProject();
    const last = Math.max(0, projectDuration(getProject()) - ticksPerFrame(frameRate));
    if (Math.abs(box.scrollLeft - ticksToPixels(playback.get().tick, zoom)) < 1.5) return;
    following.current = true;
    seek(Math.min(last, pixelsToTicks(box.scrollLeft, zoom)));
    following.current = false;
  }, [zoom]);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const place = () => {
      if (following.current || dragging.current) return;
      const x = ticksToPixels(playback.get().tick, zoom);
      if (Math.abs(box.scrollLeft - x) >= 1) box.scrollLeft = x;
    };
    place();
    const stop = playback.subscribe(place);
    box.addEventListener('scroll', followScroll, { passive: true });
    return () => {
      stop();
      box.removeEventListener('scroll', followScroll);
    };
  }, [zoom, origin, followScroll]);

  // Dragging near an edge scrolls without moving the time. Catch up once the clip is let go.
  useEffect(() => {
    if (!drag) followScroll();
  }, [drag, followScroll]);

  const setZoom = (next: number) => preferences.set({ pixelsPerSecond: clampZoom(next) });

  // Added by hand because React's touch listeners cannot stop the browser's own gestures.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    let spread = 0;
    let startZoom = 0;
    const distance = ({ touches }: TouchEvent) => {
      const [a, b] = [touches[0], touches[1]];
      return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
    };
    const onStart = (event: TouchEvent) => {
      pause();
      spread = distance(event);
      startZoom = clampZoom(preferences.get().pixelsPerSecond);
    };
    const onMove = (event: TouchEvent) => {
      const now = distance(event);
      if (!now || !spread) return;
      if (event.cancelable) event.preventDefault();
      setZoom((startZoom * now) / spread);
    };
    const onWheel = (event: WheelEvent) => {
      pause();
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(preferences.get().pixelsPerSecond * Math.exp(-event.deltaY / 300));
    };
    box.addEventListener('touchstart', onStart, { passive: true });
    box.addEventListener('touchmove', onMove, { passive: false });
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      box.removeEventListener('touchstart', onStart);
      box.removeEventListener('touchmove', onMove);
      box.removeEventListener('wheel', onWheel);
    };
  }, []);

  return (
    <section aria-label="Timeline" data-tour="timeline" className="relative h-full min-h-0 overflow-hidden bg-panel">
      <div ref={scroller} className="size-full touch-pan-x touch-pan-y overflow-auto overscroll-x-contain scrollbar-none">
        <div
          ref={content}
          className="relative min-h-full"
          style={{ width: length + viewWidth, height: bottom + ROW_HEIGHT * 3 }}
          onClick={(event) => event.target === event.currentTarget && !justDragged() && actions.select(null)}
        >
          <div className="sticky top-0 z-20 bg-panel">
            <Ruler scroller={scroller} origin={origin} gutter={0} width={length + viewWidth} zoom={zoom} scrub={false} />
          </div>

          {rows.map((row) => {
            const track = project.tracks.find(({ id }) => id === row.trackId);
            if (!track) return null;
            const Icon = ICON[track.kind];
            const clips = clipsByTrack.get(track.id) ?? [];
            return (
              <div key={track.id} role="group" aria-label={track.name} className="pointer-events-none absolute left-0" style={{ top: row.top, height: row.height, width: length + viewWidth }}>
                <div className="pointer-events-auto absolute flex items-center justify-end gap-2" style={{ right: length + origin + 10, top: CLIP_INSET, bottom: CLIP_INSET }}>
                  {track === main && !isEmpty && (
                    <button type="button" aria-pressed={track.muted} onClick={() => actions.updateTrack(track.id, { muted: !track.muted })} className={`flex flex-col items-center gap-1 px-1 text-xs whitespace-nowrap ${track.muted ? 'text-gold' : 'text-dim'}`}>
                      {track.muted ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
                      {track.muted ? 'Sound off' : 'Sound on'}
                    </button>
                  )}
                  <button type="button" aria-label={`${track.name} options`} onClick={() => { actions.select({ type: 'track', id: track.id }); openProperties(); }} className="relative grid h-full w-10 place-items-center rounded-md bg-raised text-dim">
                    <Icon size={16} aria-hidden />
                    {(track.locked || track.hidden) && <span className="absolute -top-1 -right-1 rounded-full bg-gold p-0.5 text-stage">{track.locked ? <Lock size={10} aria-label="Locked" /> : <EyeOff size={10} aria-label="Hidden" />}</span>}
                  </button>
                </div>
                <div className={`absolute inset-y-0 [&>*]:pointer-events-auto ${track.hidden ? 'opacity-40' : ''}`} style={{ left: origin, width: length }}>
                  {clips.map((view) => (
                    <ClipBlock key={view.clip.id} view={view} trackKind={track.kind} rowHeight={row.height} zoom={zoom} range={range} locked={track.locked} selected={view.clip.id === clipId} compact dragOffset={dragOffset} dragMode={drag?.mode ?? null} onGrab={begin} />
                  ))}
                  {!track.locked && !drag && <Cuts clips={clips} selectedClip={clipId} zoom={zoom} />}
                </div>
              </div>
            );
          })}

          {isEmpty && (
            <FilePicker accept={ACCEPT_ALL} multiple label="Add videos or images" onFiles={(files) => void importAndAdd(files, 'end')} className="absolute right-3 flex items-center gap-2 rounded-md bg-gold px-4 text-sm font-medium text-stage" style={{ left: origin, top: RULER_HEIGHT + CLIP_INSET, height: MAIN_HEIGHT - CLIP_INSET * 2 }}>
              <Plus size={18} aria-hidden />
              Add video
            </FilePicker>
          )}
          {!hasText && <Invitation icon={Type} label="Add text" left={origin} top={bottom} onClick={() => openPanel('text')} />}
          {!hasSound && <Invitation icon={AudioLines} label="Add sound" left={origin} top={bottom + (hasText ? 0 : ROW_HEIGHT)} onClick={() => openPanel('audio')} />}

          {drag?.guide != null && <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-10 -ml-px w-0.5 bg-glow" style={{ left: origin + ticksToPixels(drag.guide, zoom) }} />}
        </div>
      </div>

      <div aria-hidden className="pointer-events-none absolute top-6 bottom-0 z-20 w-0.5 -translate-x-1/2 rounded-full bg-ink shadow-[0_0_0_1px_rgb(0_0_0/0.35)]" style={{ left: origin }} />

      {/* Out of the way of the trim handles. */}
      {!isEmpty && !clipId && (
        <div ref={addButton} className="absolute right-3 z-20" style={{ top: RULER_HEIGHT + (MAIN_HEIGHT - 40) / 2 }}>
          <FilePicker accept={ACCEPT_ALL} multiple label="Add videos or images" onFiles={(files) => void importAndAdd(files, 'end')} className="relative grid size-10 place-items-center rounded-full bg-gold text-stage shadow-[0_2px_10px_rgb(0_0_0/0.5)]">
            <Plus size={20} aria-hidden />
          </FilePicker>
        </div>
      )}
      <div className="absolute right-2 bottom-1.5 z-20 flex overflow-hidden rounded-full bg-raised/90">
        <IconButton small icon={FoldHorizontal} label={closeGaps ? 'Gaps close by themselves' : 'Gaps stay open'} pressed={closeGaps} onClick={() => preferences.set({ closeGaps: !closeGaps })} />
        <IconButton small icon={ZoomOut} label="Zoom out" onClick={() => setZoom(zoom / 1.5)} disabledReason={zoom <= MIN_ZOOM && 'Fully zoomed out'} />
        <IconButton small icon={ZoomIn} label="Zoom in" onClick={() => setZoom(zoom * 1.5)} disabledReason={zoom >= MAX_ZOOM && 'Fully zoomed in'} />
      </div>
    </section>
  );
}
