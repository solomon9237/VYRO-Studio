import { Captions, ChevronRight, Crop, Gauge, Images, Palette, Plus, Type } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ASPECTS } from '../../core/project.ts';
import { isPicture } from '../../core/source.ts';
import { seek } from '../../engine/playback.ts';
import { listProjects } from '../../storage/projectDb.ts';
import type { SavedProject } from '../../storage/projectDb.ts';
import { openProject, startProject } from '../../storage/session.ts';
import { actions, getProject } from '../../store/editor.ts';
import { openPanel, openProperties, ui } from '../../store/ui.ts';
import { importAndAdd, matchFormat } from '../panels/addToTimeline.ts';
import { ACCEPT_ALL, FilePicker } from '../panels/ImportButton.tsx';
import { Cover } from './Cover.tsx';

interface QuickStart {
  icon: LucideIcon;
  label: string;
  accept: string;
  multiple?: boolean;
  open?: () => void;
}

/** Each one asks for files, puts them in a new project and opens the tool it is named after. */
const QUICK_STARTS: QuickStart[] = [
  { icon: Captions, label: 'Captions', accept: 'video/*,.mov', open: () => openPanel('captions') },
  { icon: Images, label: 'Photo slideshow', accept: 'image/*', multiple: true },
  { icon: Palette, label: 'Filters', accept: 'video/*,image/*,.mov', open: () => openPanel('filters') },
  { icon: Gauge, label: 'Change speed', accept: 'video/*,.mov', open: () => openProperties({ title: 'Speed', sections: ['Speed'] }) },
  { icon: Crop, label: 'Crop', accept: 'video/*,image/*,.mov', open: () => openProperties({ title: 'Crop', sections: ['Crop'] }) },
  { icon: Type, label: 'Add text', accept: 'video/*,image/*,.mov', open: () => openPanel('text') },
];

const RECENT = 4;

export function CreateScreen() {
  const [saved, setSaved] = useState<SavedProject[]>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listProjects().then(setSaved, () => setProblem('Saved projects could not be read. Your browser may be blocking storage.'));
  }, []);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : 'That did not work. Please try again.');
    }
    setBusy(false);
  };

  const start = (files: File[], open?: () => void) => {
    if (files.length === 0) return;
    void run(async () => {
      await startProject();
      const { id } = getProject();
      await importAndAdd(files, 'end');
      if (getProject().id !== id) return;
      matchFormat();
      seek(0);
      const first = getProject().clips.find(isPicture);
      actions.select(open && first ? { type: 'clip', id: first.id } : null);
      // Without a clip there is nothing for the tool to work on, and the reason is already on screen.
      if (getProject().clips.length > 0) open?.();
    });
  };

  const recent = saved.slice(0, RECENT);
  return (
    <div className="space-y-7">
      {problem && <p role="alert" className="rounded-md bg-raised px-3 py-2.5 text-sm text-danger">{problem}</p>}

      <FilePicker accept={ACCEPT_ALL} multiple label="New video" onFiles={(files) => start(files)} className="relative block overflow-hidden rounded-2xl bg-gold text-stage transition-colors hover:bg-glow active:bg-glow">
        {/* The V of the logo, much larger than the tile. */}
        <svg aria-hidden viewBox="190 230 645 564" className="absolute -top-10 -right-14 h-[180%] opacity-15">
          <path fill="currentColor" fillRule="evenodd" d="M205 245H331L556 635 772 261 757 245H819L512 778ZM261 278H312L537 668 512 712ZM382 245H443L428 261 512 405 604 245H730L556 548ZM531 437 623 278H673L556 482Z" />
        </svg>
        <span className="relative flex h-36 flex-col justify-between p-5">
          <span className="grid size-11 place-items-center rounded-xl bg-stage text-gold"><Plus size={24} aria-hidden /></span>
          <span>
            <span className="block text-xl font-medium">New video</span>
            <span className="block text-sm">Choose videos, photos or music</span>
          </span>
        </span>
      </FilePicker>

      {recent.length > 0 && (
        <section aria-label="Recent projects" className="-mx-4 flex items-stretch gap-2.5 overflow-x-auto px-4 scrollbar-none">
          {recent.map(({ id, name, cover, project }) => (
            <button key={id} type="button" disabled={!project} aria-label={`Open ${name}`} onClick={() => void run(() => openProject(id))} className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-raised disabled:opacity-50 sm:size-32">
              <Cover blob={cover} fill />
              <span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/85 to-transparent px-2 pt-6 pb-1.5 text-left text-xs">{name}</span>
            </button>
          ))}
          <button type="button" aria-label="All projects" onClick={() => ui.set({ homeTab: 'projects' })} className="grid w-12 shrink-0 place-items-center rounded-xl bg-raised text-dim hover:text-ink"><ChevronRight size={22} aria-hidden /></button>
        </section>
      )}

      <section aria-label="Start with a tool" className="grid grid-cols-3 gap-y-2 sm:grid-cols-6">
        {QUICK_STARTS.map(({ icon: Icon, label, accept, multiple, open }) => (
          <FilePicker key={label} accept={accept} multiple={multiple} label={label} onFiles={(files) => start(files, open)} className="relative flex flex-col items-center gap-2.5 rounded-xl py-4 text-center text-sm text-ink/90 transition-colors hover:bg-raised active:bg-raised">
            <Icon size={27} strokeWidth={1.75} aria-hidden />
            {label}
          </FilePicker>
        ))}
      </section>

      <section>
        <h2 className="mb-3 font-medium">Start empty</h2>
        <div className="grid grid-cols-4 gap-2">
          {ASPECTS.map(({ id, label, use, width, height }) => (
            <button key={id} type="button" disabled={busy} onClick={() => void run(() => startProject({ aspect: id, width, height }))} className="flex flex-col items-center gap-2 rounded-xl bg-raised px-1 py-3 text-center text-sm transition-colors hover:bg-hover disabled:opacity-50">
              <span aria-hidden className="grid h-8 place-items-center">
                <span className="block rounded-[3px] border-2 border-gold" style={{ width: (width / Math.max(width, height)) * 30, height: (height / Math.max(width, height)) * 30 }} />
              </span>
              {label}
              <span className="text-xs text-dim max-sm:hidden">{use}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
