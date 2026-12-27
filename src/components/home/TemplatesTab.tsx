import { useEffect, useRef } from 'react';
import { addAsset } from '../../core/operations.ts';
import { ASPECTS, createProject } from '../../core/project.ts';
import { TICKS_PER_SECOND } from '../../core/time.ts';
import { drawFrame, loadFonts } from '../../engine/compositor.ts';
import { fillTemplate, TEMPLATES } from '../../engine/templates.ts';
import type { Template } from '../../engine/templates.ts';
import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import { FilePicker } from '../panels/ImportButton.tsx';
import { Segmented } from '../ui/controls.tsx';
import { useTemplate } from './start.ts';
import { useRunner } from './useRunner.ts';

const SAMPLE_WIDTH = 360;

/** A plain scene that stands in for the user's own pictures. */
function stage(hue: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const sky = ctx.createLinearGradient(0, 0, 0, 540);
  sky.addColorStop(0, `hsl(${hue} 45% 28%)`);
  sky.addColorStop(1, `hsl(${hue + 40} 60% 58%)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 540, 540);
  ctx.fillStyle = `hsl(${hue + 50} 80% 78%)`;
  ctx.beginPath();
  ctx.arc(370, 190, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `hsl(${hue - 10} 40% 18%)`;
  ctx.beginPath();
  ctx.moveTo(0, 540);
  ctx.lineTo(0, 400);
  ctx.lineTo(170, 270);
  ctx.lineTo(300, 390);
  ctx.lineTo(400, 320);
  ctx.lineTo(540, 430);
  ctx.lineTo(540, 540);
  ctx.fill();
  return canvas;
}

/** Drawn by the same code as a real video, so it shows what the template really makes. */
function Sample({ template }: { template: Template }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shape = ASPECTS.find(({ id }) => id === template.aspect);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !shape) return;
    const scale = SAMPLE_WIDTH / shape.width;
    canvas.width = SAMPLE_WIDTH;
    canvas.height = Math.round(shape.height * scale);
    const picture = stage(TEMPLATES.indexOf(template) * 47 + 200);
    const asset = { id: 'sample', kind: 'image' as const, name: '', size: 0, duration: 0, width: 540, height: 540 };
    const project = fillTemplate(addAsset(createProject(), asset), template, ['sample']);
    let closed = false;
    const draw = () => !closed && drawFrame(ctx, project, template.sample * TICKS_PER_SECOND, () => picture, scale);
    draw();
    void loadFonts(project).then(draw);
    return () => { closed = true; };
  }, [template, shape]);
  return <canvas ref={ref} aria-hidden className="block w-full" />;
}

export function TemplatesTab() {
  const group = useStore(ui, (state) => state.templateGroup);
  const run = useRunner();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-medium">Templates</h1>
      <p className="text-sm text-dim">Choose your pictures and the layout is filled for you. Every word and picture can be changed after.</p>
      <Segmented label="Kind of template" value={group} onChange={(templateGroup) => ui.set({ templateGroup })} options={[{ value: 'social', label: 'Social' }, { value: 'marketing', label: 'Marketing' }]} />
      <div className="columns-2 gap-3 sm:columns-3">
        {TEMPLATES.filter((template) => template.group === group).map((template) => (
          <FilePicker key={template.id} accept="video/*,image/*,audio/*,.mov" multiple label={`Use the ${template.name} template`} onFiles={(files) => run(() => useTemplate(template, files))} className="relative mb-3 block break-inside-avoid overflow-hidden rounded-xl bg-raised transition-opacity hover:opacity-85 active:opacity-75">
            <Sample template={template} />
            <span className="block px-3 pt-2.5 pb-3">
              <span className="block text-sm font-medium">{template.name}</span>
              <span className="block text-xs leading-snug text-dim">{template.about}. {template.files === 1 ? '1 picture' : `${template.files} pictures`}.</span>
            </span>
          </FilePicker>
        ))}
      </div>
    </div>
  );
}
