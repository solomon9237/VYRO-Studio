import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import { CATEGORIES } from '../panels/categories.ts';
import { ToolPanel } from '../panels/ToolPanel.tsx';

export function Sidebar() {
  const panel = useStore(ui, (state) => state.panel);
  return (
    <div className="flex min-h-0 border-r border-line">
      <nav aria-label="Editing tools" data-tour="tools" className="w-20 shrink-0 overflow-y-auto border-r border-line py-1 scrollbar-none">
        {CATEGORIES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={id === panel || undefined} onClick={() => ui.set({ panel: id })} className={`flex h-11 w-full flex-col items-center justify-center gap-0.5 text-xs transition-colors ${id === panel ? 'text-gold' : 'text-dim hover:text-ink'}`}>
            <Icon size={18} aria-hidden />
            {label}
          </button>
        ))}
      </nav>
      <aside aria-label="Tool options" className="w-56 overflow-y-auto scrollbar-thin"><ToolPanel showTitle /></aside>
    </div>
  );
}
