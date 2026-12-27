import { useEffect, useRef, useState } from 'react';
import { drawFrame, loadFonts } from '../../engine/compositor.ts';
import { onPictureReady, pictureFor } from '../../engine/media/mediaEngine.ts';
import { playback } from '../../engine/playback.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, getProject, selectProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import { Transport } from './Transport.tsx';

function Stage() {
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const width = useStore(editor, (state) => selectProject(state).canvas.width);
  const height = useStore(editor, (state) => selectProject(state).canvas.height);
  const quality = useStore(preferences, (state) => state.previewQuality);
  const guides = useStore(preferences, (state) => state.safeGuides);
  const [area, setArea] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setArea({ width: entry.contentRect.width, height: entry.contentRect.height }));
    if (areaRef.current) observer.observe(areaRef.current);
    return () => observer.disconnect();
  }, []);

  const fit = Math.min(area.width / width, area.height / height) || 0;
  // Pixels finer than the screen can show only cost time. Rounded up in steps, so that
  // resizing the window does not remake the picture at every size on the way.
  const needed = Math.ceil(fit * devicePixelRatio * 8) / 8;
  const detail = Math.min(1, needed || 1) * quality;

  // Redraws only when the project or playhead changes, at most once per screen refresh.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx) return;
    canvas.width = Math.round(width * detail);
    canvas.height = Math.round(height * detail);
    let request = 0;
    const draw = () => {
      request = 0;
      drawFrame(ctx, getProject(), playback.get().tick, pictureFor, detail);
    };
    const schedule = () => { request ||= requestAnimationFrame(draw); };
    draw();
    // Text drawn before its font arrives would keep the wrong one.
    const drawWithFonts = () => {
      schedule();
      void loadFonts(getProject()).then((isNew) => isNew && schedule());
    };
    drawWithFonts();
    const stopEditor = editor.subscribe(drawWithFonts);
    const stopPlayback = playback.subscribe(schedule);
    const stopPictures = onPictureReady(schedule);
    return () => {
      cancelAnimationFrame(request);
      stopPictures();
      stopEditor();
      stopPlayback();
    };
  }, [width, height, detail]);

  return (
    <div ref={areaRef} className="relative min-h-0 flex-1 overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: width * fit, height: height * fit }}>
        <canvas ref={canvasRef} aria-label="Video preview" role="img" className="block size-full" />
        {guides && <div aria-hidden className="pointer-events-none absolute inset-x-[6%] inset-y-[10%] border border-dashed border-gold/80" />}
      </div>
    </div>
  );
}

export function Preview({ compact }: { compact: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === ref.current);
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !document.fullscreenElement && setFull(false);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const toggleFull = async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (full) return setFull(false);
    try {
      await ref.current?.requestFullscreen();
    } catch {
      // Handled below, together with browsers that have no fullscreen at all.
    }
    // iPhone Safari cannot make a page element fullscreen, so fill the window instead.
    setFull(true);
  };

  return (
    <section ref={ref} aria-label="Preview" data-tour="preview" className={`flex min-h-0 min-w-0 flex-col bg-stage ${full ? 'fixed inset-0 z-40' : 'flex-1'}`}>
      <div className={`flex min-h-0 flex-1 ${full ? '' : compact ? 'px-2 pt-1' : 'p-4'}`}><Stage /></div>
      <Transport compact={compact} full={full} onToggleFull={() => void toggleFull()} />
    </section>
  );
}
