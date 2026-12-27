import { ASPECTS, MAX_CANVAS, MIN_CANVAS, toCanvasSize } from '../../core/project.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import type { FrameRate } from '../../types/project.ts';
import { ColorField, NumberField, Row, Section, Segmented } from '../ui/controls.tsx';

export function ProjectProperties() {
  const canvas = useStore(editor, (state) => selectProject(state).canvas);
  const frameRate = useStore(editor, (state) => selectProject(state).frameRate);
  const resize = (side: 'width' | 'height') => (value: number) => actions.setCanvas({ aspect: 'custom', [side]: toCanvasSize(value) });

  return (
    <>
      <Section title="Format">
        <div className="grid grid-cols-2 gap-2 max-lg:grid-cols-4">
          {ASPECTS.map(({ id, label, use, width, height }) => (
            <button key={id} type="button" aria-pressed={canvas.aspect === id} onClick={() => actions.setCanvas({ aspect: id, width, height })} className={`flex flex-col items-center gap-1 rounded-md px-1 py-2.5 text-center text-xs transition-colors ${canvas.aspect === id ? 'bg-hover text-gold' : 'bg-raised text-dim hover:text-ink'}`}>
              <span className="grid h-7 place-items-center" aria-hidden>
                <span className="block rounded-[2px] border-2 border-current" style={{ width: (width / Math.max(width, height)) * 26, height: (height / Math.max(width, height)) * 26 }} />
              </span>
              <span className="text-sm font-medium">{label}</span>
              <span className="max-sm:hidden">{use}</span>
            </button>
          ))}
        </div>
        <Row label="Width"><NumberField label="Canvas width" value={canvas.width} min={MIN_CANVAS} max={MAX_CANVAS} step={2} onCommit={resize('width')} /></Row>
        <Row label="Height"><NumberField label="Canvas height" value={canvas.height} min={MIN_CANVAS} max={MAX_CANVAS} step={2} onCommit={resize('height')} /></Row>
      </Section>
      <Section title="Background">
        <ColorField label="Background colour" value={canvas.background} onChange={(background) => actions.setCanvas({ background }, 'background')} />
      </Section>
      <Section title="Frame rate">
        <Segmented<FrameRate> label="Frames per second" value={frameRate} onChange={actions.setFrameRate} options={([24, 25, 30, 60] as const).map((value) => ({ value, label: String(value) }))} />
      </Section>
    </>
  );
}
