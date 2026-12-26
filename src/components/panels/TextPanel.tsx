import type { TextStyle } from '../../core/operations.ts';
import { playback, pause } from '../../engine/playback.ts';
import { actions } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';

const STYLES: { name: string; sample: string; style: TextStyle }[] = [
  { name: 'Title', sample: 'text-2xl font-bold', style: { text: 'Add a title', fontSize: 150, bold: true, y: 0 } },
  { name: 'Heading', sample: 'text-lg font-bold', style: { text: 'Add a heading', fontSize: 96, bold: true, y: -0.28 } },
  { name: 'Subtitle', sample: 'text-base', style: { text: 'Add a subtitle', fontSize: 60, bold: false, y: 0.32 } },
  { name: 'Poster', sample: "font-['Anton'] text-2xl", style: { text: 'BIG NEWS', fontSize: 230, bold: false, y: 0, font: 'anton', shadow: true } },
  { name: 'Label', sample: "font-['Montserrat'] font-bold *:rounded *:bg-ink *:px-2 *:py-0.5 *:text-stage", style: { text: 'Add a label', fontSize: 70, bold: true, y: 0.2, font: 'montserrat', color: '#121110', background: '#ffffff' } },
  { name: 'Elegant', sample: "font-['Gelasio'] text-xl italic", style: { text: 'A quiet moment', fontSize: 110, bold: false, italic: true, y: 0, font: 'gelasio' } },
];

export function TextPanel() {
  const add = (style: TextStyle) => {
    pause();
    actions.addText(playback.get().tick, style);
    ui.set({ sheet: null });
  };
  return (
    <div className="space-y-2">
      {STYLES.map(({ name, sample, style }) => (
        <button key={name} type="button" onClick={() => add(style)} className={`grid h-16 w-full place-items-center rounded-md bg-raised transition-colors hover:bg-hover ${sample}`}>
          <span>{name}</span>
        </button>
      ))}
      <p className="pt-1 text-sm text-dim">Text is added at the playhead.</p>
    </div>
  );
}
