import { useEffect } from 'react';
import { Dialogs } from './components/dialogs/Dialogs.tsx';
import { Inspector } from './components/inspector/Inspector.tsx';
import { CompactBar, CompactSheet } from './components/layout/CompactBar.tsx';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { CompactTopBar, TopBar } from './components/layout/TopBar.tsx';
import { Tour } from './components/onboarding/Tour.tsx';
import { DropZone } from './components/panels/DropZone.tsx';
import { Preview } from './components/preview/Preview.tsx';
import { HomeScreen } from './components/projects/HomeScreen.tsx';
import { Timeline } from './components/timeline/Timeline.tsx';
import { TouchTimeline } from './components/timeline/TouchTimeline.tsx';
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
        <Preview compact={false} />
        <aside aria-label="Properties" data-tour="properties" className="overflow-y-auto border-l border-line scrollbar-thin"><Inspector /></aside>
      </div>
      <div className="h-[34%] min-h-52 shrink-0 border-t border-line"><Timeline /></div>
    </>
  );
}

function CompactWorkspace() {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
        <Preview compact />
        <div className="h-[36%] min-h-0 shrink-0 border-t border-line landscape:h-full landscape:w-1/2 landscape:border-t-0 landscape:border-l"><TouchTimeline /></div>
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
    if (view === 'editor' && !preferences.get().tourSeen) ui.set({ tour: true });
  }, [view]);
  if (view === 'home') {
    return (
      <div className="flex h-dvh flex-col bg-panel">
        <HomeScreen />
        <Dialogs />
        <Tooltip />
      </div>
    );
  }
  return (
    <div className="flex h-dvh flex-col bg-panel">
      {compact ? <CompactTopBar /> : <TopBar />}
      {compact ? <CompactWorkspace /> : <DesktopWorkspace />}
      <Dialogs />
      <DropZone />
      <Tour />
      <Tooltip />
    </div>
  );
}
