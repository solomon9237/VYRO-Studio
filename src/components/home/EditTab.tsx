import { ChevronRight, ImagePlus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { listProjects } from '../../storage/projectDb.ts';
import type { SavedProject } from '../../storage/projectDb.ts';
import { openProject } from '../../storage/session.ts';
import { ui } from '../../store/ui.ts';
import { ACCEPT_ALL, FilePicker } from '../panels/ImportButton.tsx';
import { Cover } from '../projects/Cover.tsx';
import { Hero } from './Hero.tsx';
import { startWith } from './start.ts';
import { ToolTile } from './ToolTile.tsx';
import { HOME_GRID } from './tools.ts';
import { useRunner } from './useRunner.ts';

const RECENT = 4;
const CARD = 'relative flex h-32 flex-col justify-between overflow-hidden rounded-2xl p-4 transition-colors';

export function EditTab() {
  const [saved, setSaved] = useState<SavedProject[]>([]);
  const run = useRunner();
  useEffect(() => {
    listProjects().then(setSaved, () => ui.set({ problem: 'Saved projects could not be read. Your browser may be blocking storage.' }));
  }, []);

  return (
    <div className="space-y-6">
      <Hero>
      <div className="grid grid-cols-[8fr_5fr] gap-3 md:pb-6">
        <FilePicker accept={ACCEPT_ALL} multiple label="New video" onFiles={(files) => run(() => startWith(files))} className={`${CARD} bg-gold text-stage hover:bg-glow active:bg-glow`}>
          {/* The V of the logo, much larger than the card. */}
          <svg aria-hidden viewBox="190 230 645 564" className="absolute -top-8 -right-16 h-[180%] opacity-15">
            <path fill="currentColor" fillRule="evenodd" d="M205 245H331L556 635 772 261 757 245H819L512 778ZM261 278H312L537 668 512 712ZM382 245H443L428 261 512 405 604 245H730L556 548ZM531 437 623 278H673L556 482Z" />
          </svg>
          <span className="relative grid size-10 place-items-center rounded-xl bg-stage text-gold"><Plus size={22} aria-hidden /></span>
          <span className="relative text-lg leading-tight font-medium">New video</span>
        </FilePicker>
        <FilePicker accept="image/*" label="Edit photo" onFiles={(files) => run(() => startWith(files, 'photo'))} className={`${CARD} bg-raised text-ink hover:bg-hover active:bg-hover`}>
          <span className="grid size-10 place-items-center rounded-xl bg-gold text-stage"><ImagePlus size={20} aria-hidden /></span>
          <span className="text-lg leading-tight font-medium">Edit photo</span>
        </FilePicker>
      </div>
      </Hero>

      {saved.length > 0 && (
        <section aria-label="Recent projects" className="-mx-4 flex items-stretch gap-2.5 overflow-x-auto px-4 scrollbar-none">
          {saved.slice(0, RECENT).map(({ id, name, cover, project }) => (
            <button key={id} type="button" disabled={!project} aria-label={`Open ${name}`} onClick={() => run(() => openProject(id))} className="relative grid size-22 shrink-0 place-items-center overflow-hidden rounded-xl bg-raised disabled:opacity-50 sm:size-32">
              <Cover blob={cover} fill />
              <span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/85 to-transparent px-2 pt-6 pb-1.5 text-left text-xs text-white">{name}</span>
            </button>
          ))}
          <button type="button" aria-label="All projects" onClick={() => ui.set({ homeTab: 'library' })} className="grid w-12 shrink-0 place-items-center rounded-xl bg-raised text-dim hover:text-ink"><ChevronRight size={22} aria-hidden /></button>
        </section>
      )}

      <section aria-label="Tools" className="grid grid-cols-3 gap-y-1 sm:grid-cols-6">
        {HOME_GRID.map((id) => <ToolTile key={id} id={id} />)}
      </section>
    </div>
  );
}
