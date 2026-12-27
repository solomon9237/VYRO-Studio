import { FolderOpen, LayoutTemplate, Orbit, Scissors, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import type { HomeTab } from '../../store/ui.ts';
import { ProjectsList } from '../projects/ProjectsList.tsx';
import { Logo } from '../ui/Logo.tsx';
import { AiTab } from './AiTab.tsx';
import { EditTab } from './EditTab.tsx';
import { HomeSheets } from './HomeSheets.tsx';
import { MeTab } from './MeTab.tsx';
import { PullToRefresh } from './PullToRefresh.tsx';
import { TemplatesTab } from './TemplatesTab.tsx';

const TABS: { id: HomeTab; label: string; icon: LucideIcon; body: ReactNode }[] = [
  { id: 'edit', label: 'Edit', icon: Scissors, body: <EditTab /> },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate, body: <TemplatesTab /> },
  { id: 'ai', label: 'AI Lab', icon: Orbit, body: <AiTab /> },
  { id: 'library', label: 'Library', icon: FolderOpen, body: <ProjectsList /> },
  { id: 'me', label: 'Me', icon: UserRound, body: <MeTab /> },
];

export function HomeScreen() {
  const tab = useStore(ui, (state) => state.homeTab);
  const area = useRef<HTMLElement>(null);
  const problem = useStore(ui, (state) => state.problem);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-stage">
      {/* On a phone the Edit tab opens with a picture that reaches the top and holds the name. */}
      <header className={`${tab === 'edit' ? 'max-md:hidden' : ''} mx-auto flex w-full max-w-3xl shrink-0 items-center gap-2.5 px-4 pt-4 pb-3`}>
        <Logo size={32} />
        <p className="text-lg font-medium">VYRO Studio</p>
      </header>
      <PullToRefresh key={`pull-${tab}`} area={area} />
      <main key={tab} ref={area} className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain scrollbar-thin">
        <div className="mx-auto max-w-3xl px-4 pt-2 pb-8">
          {problem && <p role="alert" className="mb-4 rounded-md bg-raised px-3 py-2.5 text-sm text-danger">{problem}</p>}
          {TABS.find(({ id }) => id === tab)?.body}
        </div>
      </main>
      <nav aria-label="Main" className="flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:absolute md:inset-x-0 md:top-3 md:mx-auto md:w-full md:max-w-3xl md:justify-end md:gap-1 md:border-0 md:bg-transparent md:px-4">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={id === tab ? 'page' : undefined} onClick={() => ui.set({ homeTab: id, problem: '' })} className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-xs md:flex-none md:flex-row md:gap-2 md:rounded-md md:px-2.5 md:py-2 md:text-sm ${id === tab ? 'text-gold md:bg-raised' : 'text-dim hover:text-ink'}`}>
            <Icon size={22} strokeWidth={1.75} aria-hidden className="md:size-4.5" />
            {label}
          </button>
        ))}
      </nav>
      <HomeSheets />
    </div>
  );
}
