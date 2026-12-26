import { useEffect } from 'react';
import { Dialogs } from './components/dialogs/Dialogs.tsx';
import { Inspector } from './components/inspector/Inspector.tsx';
import { CompactBar, CompactSheet } from './components/layout/CompactBar.tsx';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { TopBar } from './components/layout/TopBar.tsx';
import { Tour } from './components/onboarding/Tour.tsx';
import { DropZone } from './components/panels/DropZone.tsx';
import { Preview } from './components/preview/Preview.tsx';
import { Timeline } from './components/timeline/Timeline.tsx';
import { ProjectsScreen } from './components/projects/ProjectsScreen.tsx';
import { Tooltip } from './components/ui/Tooltip.tsx';
import { useCompact } from './hooks/useMediaQuery.ts';
import { useShortcuts } from './hooks/useShortcuts.ts';
import { useStore } from './store/createStore.ts';
import { preferences } from './store/preferences.ts';
import { ui } from './store/ui.ts';

function DesktopWorkspace() {
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_280px]">
        <Sidebar />
        <Preview />
        <aside aria-label="Properties" data-tour="properties" className="overflow-y-auto border-l border-line scrollbar-thin"><Inspector /></aside>
      </div>
      <div className="h-[34%] min-h-52 shrink-0 border-t border-line"><Timeline compact={false} /></div>
    </>
  );
}

function CompactWorkspace() {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
        <Preview />
        <div className="h-[36%] min-h-0 shrink-0 border-t border-line landscape:h-full landscape:w-1/2 landscape:border-t-0 landscape:border-l"><Timeline compact /></div>
      </div>
      <CompactBar />
      <CompactSheet />
    </>
  );
}

export function App() {
  const compact = useCompact();
  const view = useStore(ui, (state) => state.view);
  useShortcuts();
  useEffect(() => {
    if (!preferences.get().tourSeen) ui.set({ tour: true });
  }, []);
  if (view === 'projects') {
    return (
      <div className="flex h-dvh flex-col bg-panel">
        <ProjectsScreen />
        <Tooltip />
      </div>
    );
  }
  return (
    <div className="flex h-dvh flex-col bg-panel">
      <TopBar compact={compact} />
      {compact ? <CompactWorkspace /> : <DesktopWorkspace />}
      <Dialogs />
      <DropZone />
      <Tour />
      <Tooltip />
    </div>
  );
}
