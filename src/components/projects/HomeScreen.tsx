import { FolderOpen, Plus, Settings, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { account } from '../../account/account.ts';
import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import { Logo } from '../ui/Logo.tsx';
import { AccountScreen } from '../account/AccountScreen.tsx';
import { CreateScreen } from './CreateScreen.tsx';
import { ProjectsList } from './ProjectsList.tsx';

function Tab({ icon: Icon, label, active, onClick }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-current={active ? 'page' : undefined} onClick={onClick} className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-xs md:flex-none md:flex-row md:gap-2 md:rounded-md md:px-3 md:py-2 md:text-sm ${active ? 'text-gold md:bg-raised' : 'text-dim hover:text-ink'}`}>
      <Icon size={22} strokeWidth={1.75} aria-hidden className="md:size-4.5" />
      {label}
    </button>
  );
}

export function HomeScreen() {
  const tab = useStore(ui, (state) => state.homeTab);
  const status = useStore(account, (state) => state.status);
  const hasAccounts = status === 'in' || status === 'out';
  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-stage">
      <header className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-2.5 px-4 pt-4 pb-3">
        <Logo size={32} />
        <p className="text-lg font-medium">VYRO Studio</p>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto max-w-3xl px-4 pt-2 pb-8">{tab === 'account' && hasAccounts ? <AccountScreen /> : tab === 'projects' ? <ProjectsList /> : <CreateScreen />}</div>
      </main>
      <nav aria-label="Main" className="flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:absolute md:inset-x-0 md:top-3 md:mx-auto md:w-full md:max-w-3xl md:justify-end md:gap-1 md:border-0 md:bg-transparent md:px-4">
        <Tab icon={Plus} label="Create" active={tab === 'create'} onClick={() => ui.set({ homeTab: 'create' })} />
        <Tab icon={FolderOpen} label="Projects" active={tab === 'projects'} onClick={() => ui.set({ homeTab: 'projects' })} />
        {hasAccounts && <Tab icon={UserRound} label={status === 'in' ? 'Account' : 'Log in'} active={tab === 'account'} onClick={() => ui.set({ homeTab: 'account' })} />}
        <Tab icon={Settings} label="Settings" onClick={() => ui.set({ dialog: 'settings' })} />
      </nav>
    </div>
  );
}
