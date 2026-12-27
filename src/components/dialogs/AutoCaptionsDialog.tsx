import { useEffect, useRef, useState } from 'react';
import { captionsOf } from '../../core/operations.ts';
import { audibleClips } from '../../engine/export/sound.ts';
import { isSaved, LANGUAGES, MODELS, WEAK_LANGUAGES } from '../../engine/speech/models.ts';
import type { SpeechModel } from '../../engine/speech/models.ts';
import { transcribe } from '../../engine/speech/transcribe.ts';
import type { SpeechProgress, Voices } from '../../engine/speech/transcribe.ts';
import { pause } from '../../engine/playback.ts';
import { actions, getProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import { preferences } from '../../store/preferences.ts';
import { openPanel } from '../../store/ui.ts';
import { CAPTION_STYLE } from '../panels/captionStyle.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Button, Row, Segmented, Select } from '../ui/controls.tsx';
import { keepAwake } from './keepAwake.ts';

const MEGABYTE = 1_000_000;

function describe({ stage, done, total }: SpeechProgress): { title: string; share: number } {
  const share = total > 0 ? Math.min(1, done / total) : 0;
  if (stage === 'sound') return { title: 'Reading the sound…', share };
  if (stage === 'model') return { title: total > 0 ? `Getting the speech model, ${Math.round(done / MEGABYTE)} of ${Math.round(total / MEGABYTE)} MB` : 'Getting the speech model…', share };
  return { title: 'Listening and writing…', share };
}

export function AutoCaptionsDialog({ onClose }: { onClose: () => void }) {
  const [project] = useState(getProject);
  const kinds = new Set(audibleClips(project).map((clip) => clip.kind));
  const [voices, setVoices] = useState<Voices>(kinds.has('video') ? 'video' : 'audio');
  const [model, setModel] = useState<SpeechModel>('base');
  const [language, setLanguage] = useState(preferences.get().captionLanguage);
  const [saved, setSaved] = useState(false);
  const [progress, setProgress] = useState<SpeechProgress | null>(null);
  const [problem, setProblem] = useState('');
  const abort = useRef<AbortController | null>(null);
  const existing = captionsOf(project).length;

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    let current = true;
    void isSaved(model).then((yes) => current && setSaved(yes));
    return () => { current = false; };
  }, [model]);

  const start = async () => {
    const controller = new AbortController();
    abort.current = controller;
    pause();
    setProblem('');
    preferences.set({ captionLanguage: language });
    setProgress({ stage: 'sound', done: 0, total: 1 });
    const letSleep = await keepAwake();
    try {
      const lines = await transcribe(project, library.get().files, { model, language, voices }, setProgress, controller.signal);
      if (getProject().id !== project.id) return;
      if (lines.length === 0) setProblem('No speech was heard. Check that the right sound is chosen and that the voice is loud enough.');
      else {
        actions.replaceCaptions(lines, CAPTION_STYLE);
        onClose();
        openPanel('captions');
      }
    } catch (error) {
      if (!controller.signal.aborted) setProblem(error instanceof Error && error.message ? error.message : 'The captions could not be made. Please try again.');
    } finally {
      letSleep();
      setProgress(null);
    }
  };

  if (kinds.size === 0) {
    return <Dialog title="Auto captions" onClose={onClose}><p className="p-4 text-sm text-dim">Add a video with sound, or a voice recording, to the timeline first.</p></Dialog>;
  }
  const { title, share } = progress ? describe(progress) : { title: '', share: 0 };
  return (
    <Dialog title="Auto captions" onClose={onClose} busy={progress !== null}>
      {progress ? (
        <div className="space-y-4 p-4 text-sm">
          <p role="status" className="font-medium tabular-nums">{title}</p>
          <div role="progressbar" aria-label="Caption progress" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-raised">
            <div className="h-full bg-gold transition-[width] duration-300" style={{ width: `${share * 100}%` }} />
          </div>
          <p className="text-dim">Keep this page open and on screen. On a phone this can take longer than the video itself.</p>
          <Button onClick={() => abort.current?.abort()}>Cancel</Button>
        </div>
      ) : (
        <div className="space-y-4 p-4 text-sm">
          <Row label="Language spoken"><Select label="Language spoken" value={language} options={LANGUAGES.map(([value, label]) => ({ value, label }))} onChange={setLanguage} /></Row>
          {WEAK_LANGUAGES.has(language) && <p className="text-gold">This model has heard little of this language, so expect many mistakes to correct.</p>}
          {kinds.size > 1 && <Row label="Listen to"><Segmented<Voices> label="Listen to" value={voices} onChange={setVoices} options={[{ value: 'video', label: 'Videos' }, { value: 'audio', label: 'Audio' }, { value: 'all', label: 'Both' }]} /></Row>}
          <Row label="Model"><Segmented<SpeechModel> label="Model" value={model} onChange={setModel} options={(Object.keys(MODELS) as SpeechModel[]).map((value) => ({ value, label: MODELS[value].label }))} /></Row>
          <p className="text-dim">{saved ? 'The speech model is already on this device.' : `The first time, this downloads a speech model of about ${MODELS[model].megabytes} MB. Use Wi-Fi if your data is limited. It is kept for next time.`}</p>
          {existing > 0 && <p className="text-dim">This replaces the {existing === 1 ? 'caption' : `${existing} captions`} already here. You can undo it.</p>}
          {problem && <p role="alert" className="text-danger">{problem}</p>}
          <div className="*:w-full"><Button primary onClick={() => void start()}>Write captions</Button></div>
          <p className="text-dim">Your video is not uploaded. The model listens on this device. Check the words after, most of all names.</p>
        </div>
      )}
    </Dialog>
  );
}
