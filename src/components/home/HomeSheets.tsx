import { Camera, Check, Copy, Share2, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { startProject } from '../../storage/session.ts';
import { useStore } from '../../store/createStore.ts';
import { openPanel, ui } from '../../store/ui.ts';
import { FilePicker } from '../panels/ImportButton.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { Button, Segmented } from '../ui/controls.tsx';
import { formatBytes } from './formatBytes.ts';
import { autoClip, startWith } from './start.ts';
import { ToolRow } from './ToolTile.tsx';
import { ALL_TOOLS, PHOTO_TOOLS, toolOf } from './tools.ts';
import { useRunner } from './useRunner.ts';
import { VoiceRecorder } from './VoiceRecorder.tsx';

const PICK = 'relative flex min-h-12 items-center justify-center gap-2 rounded-lg bg-gold px-4 font-medium text-stage hover:bg-glow';
const close = () => ui.set({ homeSheet: null });

function Shoot() {
  const run = useRunner();
  const use = (files: File[]) => { close(); run(() => startWith(files)); };
  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-2">
        <FilePicker accept="video/*" capture="environment" label="Film a video" onFiles={use} className={PICK}><Video size={19} aria-hidden />Film</FilePicker>
        <FilePicker accept="image/*" capture="environment" label="Take a photo" onFiles={use} className={PICK}><Camera size={19} aria-hidden />Photo</FilePicker>
      </div>
      <p className="text-sm text-dim pointer-coarse:hidden">On a phone these open the camera. On a computer they open your files.</p>
      <div className="border-t border-line pt-3"><p className="mb-1 text-center text-sm font-medium">Or record your voice</p><VoiceRecorder action="Use in a new project" onUse={(file) => use([file])} /></div>
    </div>
  );
}

const LENGTHS = [15, 30, 60].map((value) => ({ value, label: `${value} s` }));

function Clipper() {
  const run = useRunner();
  const [seconds, setSeconds] = useState(30);
  return (
    <div className="space-y-4 p-4">
      <p className="text-sm leading-relaxed text-dim">Choose a long video. The loudest, liveliest parts are kept, in order, and you can change the result. It goes by sound, so check that nothing important was left out.</p>
      <div className="space-y-2"><p className="text-sm font-medium">Length to aim for</p><Segmented label="Length to aim for" value={seconds} onChange={setSeconds} options={LENGTHS} /></div>
      <FilePicker accept="video/*,.mov,.mkv" label="Choose a long video" onFiles={([file]) => { close(); run(() => autoClip(file, seconds)); }} className={PICK}>Choose a video</FilePicker>
    </div>
  );
}

function Space() {
  const [space, setSpace] = useState<{ used: number; allowed: number } | null>(null);
  useEffect(() => {
    void navigator.storage?.estimate?.().then(({ usage = 0, quota = 0 }) => setSpace({ used: usage, allowed: quota }), () => undefined);
  }, []);
  return (
    <div className="space-y-4 p-4 text-sm leading-relaxed">
      {space && space.allowed > 0 ? (
        <div className="space-y-2">
          <p><span className="text-2xl font-medium">{formatBytes(space.used)}</span> <span className="text-dim">used of about {formatBytes(space.allowed)} this browser allows</span></p>
          <div className="h-2 overflow-hidden rounded-full bg-raised"><div className="h-full min-w-1 rounded-full bg-gold" style={{ width: `${Math.min(100, (space.used / space.allowed) * 100)}%` }} /></div>
        </div>
      ) : <p className="text-dim">This browser does not say how much room is left.</p>}
      <p className="text-dim">Your projects are kept on this device, not online. To move one to another device, back it up from the Library and restore it there.</p>
      <Button onClick={() => ui.set({ homeSheet: null, homeTab: 'library' })}>Open the Library</Button>
    </div>
  );
}

function Desktop() {
  const address = location.origin + location.pathname;
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(address).then(() => setCopied(true), () => undefined);
  return (
    <div className="space-y-4 p-4 text-sm leading-relaxed">
      <p>Open this address in Chrome, Edge or Safari on a computer. You get wider panels, more tracks and keyboard shortcuts.</p>
      <p className="rounded-lg bg-raised px-3.5 py-3 font-medium break-all select-all">{address}</p>
      <div className="flex flex-wrap gap-2">
        <Button primary onClick={() => void copy()}>{copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{copied ? 'Copied' : 'Copy address'}</Button>
        {typeof navigator.share === 'function' && <Button onClick={() => void navigator.share({ title: 'VYRO Studio', url: address }).catch(() => undefined)}><Share2 size={16} aria-hidden />Send it</Button>}
      </div>
      <p className="text-dim">Projects stay on the device where they were made. Back one up from the Library to carry it over.</p>
    </div>
  );
}

function TextStart() {
  const run = useRunner();
  return (
    <div className="grid gap-2 p-4">
      <FilePicker accept="video/*,image/*,.mov" label="On a video or photo" onFiles={(files) => { close(); run(() => startWith(files, 'text')); }} className={PICK}>On a video or photo</FilePicker>
      <Button onClick={() => { close(); run(async () => { await startProject(); openPanel('text'); }); }}>On an empty canvas</Button>
    </div>
  );
}

function Soon() {
  const id = useStore(ui, (state) => state.soonTool);
  const soon = id && toolOf(id).soon;
  if (!id || !soon) return null;
  return (
    <div className="space-y-3 p-4 text-sm leading-relaxed">
      <p className="text-base font-medium">Not available yet</p>
      <p className="text-dim">{soon.why}</p>
      {soon.instead && <p className="text-dim"><span className="text-ink">What you can use today:</span> {soon.instead}</p>}
      {id === 'autoCaptions' ? <ToolRow id="captions" /> : <Button onClick={close}>OK</Button>}
    </div>
  );
}

export function HomeSheets() {
  const sheet = useStore(ui, (state) => state.homeSheet);
  const soonTool = useStore(ui, (state) => state.soonTool);
  const run = useRunner();
  if (!sheet) return null;
  const content: Record<typeof sheet, [title: string, body: ReactNode]> = {
    photo: ['Photo tools', <div key="photo" className="p-2">{PHOTO_TOOLS.map((id) => <ToolRow key={id} id={id} />)}</div>],
    all: ['All tools', <div key="all" className="p-2">{ALL_TOOLS.map((id) => <ToolRow key={id} id={id} />)}</div>],
    shoot: ['Shoot and record', <Shoot key="shoot" />],
    record: ['Record', <div key="record" className="p-4"><VoiceRecorder action="Use in a new project" onUse={(file) => { close(); run(() => startWith([file])); }} /></div>],
    clipper: ['Auto clipper', <Clipper key="clipper" />],
    space: ['Space', <Space key="space" />],
    desktop: ['Desktop editor', <Desktop key="desktop" />],
    text: ['Add text', <TextStart key="text" />],
    soon: [soonTool ? toolOf(soonTool).label : '', <Soon key="soon" />],
  };
  const [title, body] = content[sheet];
  // Keyed, so that one sheet opening another starts as a new dialog.
  return <Dialog key={sheet} title={title} onClose={() => ui.get().homeSheet === sheet && close()}>{body}</Dialog>;
}
