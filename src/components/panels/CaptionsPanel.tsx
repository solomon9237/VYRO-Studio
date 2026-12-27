import { Captions } from 'lucide-react';
import { useState } from 'react';
import { parseSubtitles, splitScript } from '../../core/captions.ts';
import { captionsOf, isClipLocked } from '../../core/operations.ts';
import type { TextPatch } from '../../core/operations.ts';
import { formatClock, toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { pause, playback, seek } from '../../engine/playback.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectedClipId, selectProject } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import { Button } from '../ui/controls.tsx';
import { CAPTION_STYLE } from './captionStyle.ts';
import { ImportButton } from './ImportButton.tsx';

const LOOKS: { name: string; sample: string; look: TextPatch }[] = [
  { name: 'Outline', sample: "font-['Montserrat'] font-bold [text-shadow:0_0_3px_#000,0_0_3px_#000]", look: { font: 'montserrat', bold: true, color: '#ffffff', outline: '#000000', background: null, reveal: 'none' } },
  { name: 'Box', sample: '*:rounded *:bg-black *:px-1.5', look: { font: 'fira', bold: false, color: '#ffffff', outline: null, background: '#000000', reveal: 'none' } },
  { name: 'Highlight', sample: "font-['Montserrat'] font-bold text-[#ffd34d]", look: { font: 'montserrat', bold: true, color: '#ffffff', outline: '#000000', background: null, reveal: 'highlight', accent: '#ffd34d' } },
  { name: 'One by one', sample: "font-['Anton']", look: { font: 'anton', bold: false, color: '#ffffff', outline: '#000000', background: null, reveal: 'words' } },
];

export function CaptionsPanel() {
  const project = useStore(editor, selectProject);
  const selected = useStore(editor, selectedClipId);
  const captions = captionsOf(project);
  const [script, setScript] = useState('');
  const [problem, setProblem] = useState('');

  const addScript = () => {
    pause();
    actions.addCaptions(splitScript(script, playback.get().tick), CAPTION_STYLE);
    setScript('');
  };
  const importFile = async (file: File) => {
    const lines = parseSubtitles(await file.text());
    setProblem(lines.length === 0 ? `No captions were found in ${file.name}. Choose an SRT or VTT file.` : '');
    actions.addCaptions(lines, CAPTION_STYLE);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2 *:first:w-full">
        <Button primary onClick={() => ui.set({ dialog: 'autoCaptions' })}><Captions size={17} aria-hidden />Auto captions</Button>
        <p className="text-sm text-dim">Listens to your video and writes them for you, on this device.</p>
      </div>
      <div className="space-y-2">
        <textarea aria-label="Caption script" rows={4} value={script} onChange={(event) => setScript(event.target.value)} placeholder="Type or paste what is said" className="block w-full resize-y rounded-md bg-raised px-2.5 py-2 text-sm placeholder:text-dim" />
        <Button disabled={!script.trim()} onClick={addScript}>Add captions at playhead</Button>
        <p className="text-sm text-dim">The text is cut into short captions at a normal speaking pace. Drag them on the timeline to match the voice.</p>
      </div>
      <ImportButton quiet accept=".srt,.vtt,text/vtt" onFiles={([file]) => file && void importFile(file)}>Import SRT or VTT file</ImportButton>
      {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}
      {captions.length > 0 && (
        <>
          <div>
            <h3 className="mb-2 text-sm font-medium">Look of all captions</h3>
            <div className="grid grid-cols-2 gap-2">
              {LOOKS.map(({ name, sample, look }) => <button key={name} type="button" onClick={() => actions.styleCaptions(look)} className={`min-h-11 rounded-md bg-raised text-sm hover:bg-hover ${sample}`}><span>{name}</span></button>)}
            </div>
          </div>
          <ul className="space-y-1.5">
            {captions.map((clip) => (
              <li key={clip.id} className={`flex items-start gap-1 rounded-md bg-raised ${clip.id === selected ? 'ring-2 ring-gold' : ''}`}>
                <button type="button" aria-label={`Go to caption at ${formatClock(toSeconds(clip.start))}`} onClick={() => { seek(clip.start); actions.select({ type: 'clip', id: clip.id }); }} className="min-h-9 px-2 text-xs text-gold tabular-nums">{formatClock(toSeconds(clip.start))}</button>
                <textarea aria-label="Caption text" rows={Math.max(1, Math.ceil(clip.text.length / 20))} disabled={isClipLocked(project, clip)} value={clip.text} onChange={(event) => actions.updateText(clip.id, { text: event.target.value }, `${clip.id}.text`)} className="min-w-0 flex-1 resize-none bg-transparent py-2 pr-2 text-sm" />
              </li>
            ))}
          </ul>
        </>
      )}
      {captions.length > 0 && <Button onClick={() => { const last = captions.at(-1); const at = last ? last.start + last.duration : 0; actions.addCaptions([{ start: at, duration: 2 * TICKS_PER_SECOND, text: 'New caption' }], CAPTION_STYLE); seek(at); }}>Add one more</Button>}
    </div>
  );
}
