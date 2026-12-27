import { Maximize, Minimize, Pause, Play, Redo2, SkipBack, SkipForward, StepBack, StepForward, Undo2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { projectDuration } from '../../core/operations.ts';
import { ASPECTS } from '../../core/project.ts';
import { formatTimecode } from '../../core/time.ts';
import { playback, seek, stepFrames, togglePlay } from '../../engine/playback.ts';
import { goToEnd } from '../../hooks/useShortcuts.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, getProject, selectProject } from '../../store/editor.ts';
import { preferences } from '../../store/preferences.ts';
import type { PreviewQuality } from '../../store/preferences.ts';
import { IconButton } from '../ui/controls.tsx';

/** Written straight to the page: re-rendering for every frame would waste the time needed to draw it. */
function CurrentTime() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const update = () => {
      if (ref.current) ref.current.textContent = formatTimecode(playback.get().tick, getProject().frameRate);
    };
    update();
    const stops = [playback.subscribe(update), editor.subscribe(update)];
    return () => stops.forEach((stop) => stop());
  }, []);
  return <span ref={ref} className="text-ink" />;
}

const SELECT = 'h-8 rounded-md bg-raised px-1.5 text-sm text-dim hover:text-ink pointer-coarse:h-10';

/** The phone version has large buttons and leaves format and quality to their own screens. */
function CompactTransport({ full, onToggleFull }: { full: boolean; onToggleFull: () => void }) {
  const playing = useStore(playback, (state) => state.playing);
  const duration = useStore(editor, (state) => projectDuration(selectProject(state)));
  const frameRate = useStore(editor, (state) => selectProject(state).frameRate);
  const canUndo = useStore(editor, (state) => state.history.past.length > 0);
  const canRedo = useStore(editor, (state) => state.history.future.length > 0);
  return (
    <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-stage px-2 py-0.5">
      <p className="pl-1 text-xs whitespace-nowrap text-dim tabular-nums">
        <CurrentTime /> / {formatTimecode(duration, frameRate)}
      </p>
      <div className="flex items-center">
        <span className="contents max-[359px]:hidden"><IconButton icon={StepBack} label="Previous frame" onClick={() => stepFrames(-1)} /></span>
        <button type="button" aria-label={playing ? 'Pause' : 'Play'} aria-disabled={duration === 0 || undefined} data-tip={duration === 0 ? 'Add something to the timeline first' : undefined} onClick={() => duration > 0 && togglePlay()} className={`grid size-11 place-items-center ${duration === 0 ? 'text-dim/40' : 'text-ink active:text-gold'}`}>
          {playing ? <Pause size={24} aria-hidden /> : <Play size={24} aria-hidden />}
        </button>
        <span className="contents max-[359px]:hidden"><IconButton icon={StepForward} label="Next frame" onClick={() => stepFrames(1)} /></span>
      </div>
      <div className="flex justify-end">
        <IconButton icon={Undo2} label="Undo" onClick={actions.undo} disabledReason={!canUndo && 'Nothing to undo'} />
        <IconButton icon={Redo2} label="Redo" onClick={actions.redo} disabledReason={!canRedo && 'Nothing to redo'} />
        <IconButton icon={full ? Minimize : Maximize} label={full ? 'Exit full screen' : 'Full screen'} onClick={onToggleFull} />
      </div>
    </div>
  );
}

export function Transport({ compact, ...props }: { compact: boolean; full: boolean; onToggleFull: () => void }) {
  return compact ? <CompactTransport {...props} /> : <WideTransport {...props} />;
}

function WideTransport({ full, onToggleFull }: { full: boolean; onToggleFull: () => void }) {
  const playing = useStore(playback, (state) => state.playing);
  const duration = useStore(editor, (state) => projectDuration(selectProject(state)));
  const frameRate = useStore(editor, (state) => selectProject(state).frameRate);
  const aspect = useStore(editor, (state) => selectProject(state).canvas.aspect);
  const quality = useStore(preferences, (state) => state.previewQuality);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-line bg-panel px-2 py-1">
      <p className="w-36 pl-1 text-sm whitespace-nowrap text-dim tabular-nums max-sm:w-auto">
        <CurrentTime /> / {formatTimecode(duration, frameRate)}
      </p>
      <div className="flex items-center">
        <span className="contents max-sm:hidden"><IconButton icon={SkipBack} label="Go to start" shortcut="Home" onClick={() => seek(0)} /></span>
        <IconButton icon={StepBack} label="Previous frame" shortcut="←" onClick={() => stepFrames(-1)} />
        <IconButton icon={playing ? Pause : Play} label={playing ? 'Pause' : 'Play'} shortcut="Space" onClick={togglePlay} disabledReason={duration === 0 && 'Add something to the timeline first'} />
        <IconButton icon={StepForward} label="Next frame" shortcut="→" onClick={() => stepFrames(1)} />
        <span className="contents max-sm:hidden"><IconButton icon={SkipForward} label="Go to end" shortcut="End" onClick={goToEnd} /></span>
      </div>
      <div className="flex items-center justify-end gap-1.5">
        <select aria-label="Aspect ratio" data-tip="Aspect ratio" value={aspect} className={`${SELECT} max-[379px]:hidden`} onChange={(event) => {
          const preset = ASPECTS.find((item) => item.id === event.target.value);
          if (preset) actions.setCanvas({ aspect: preset.id, width: preset.width, height: preset.height });
          event.target.blur();
        }}>
          {ASPECTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          {aspect === 'custom' && <option value="custom">Custom</option>}
        </select>
        <select aria-label="Preview quality" data-tip="Preview quality. Exports are always full quality" value={quality} className={`${SELECT} max-sm:hidden`} onChange={(event) => preferences.set({ previewQuality: Number(event.target.value) as PreviewQuality })}>
          <option value={1}>Full</option>
          <option value={0.5}>Half</option>
          <option value={0.25}>Quarter</option>
        </select>
        <IconButton icon={full ? Minimize : Maximize} label={full ? 'Exit full screen' : 'Full screen'} onClick={onToggleFull} />
      </div>
    </div>
  );
}
