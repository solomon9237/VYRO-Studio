import { useEffect, useLayoutEffect } from 'react';
import { account } from './account/account.ts';
import { LoginGate } from './components/account/AccountScreen.tsx';
import { Dialogs } from './components/dialogs/Dialogs.tsx';
import { Inspector } from './components/inspector/Inspector.tsx';
import { CompactBar, CompactSheet } from './components/layout/CompactBar.tsx';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { CompactTopBar, TopBar } from './components/layout/TopBar.tsx';
import { WorkingNote } from './components/layout/WorkingNote.tsx';
import { Tour } from './components/onboarding/Tour.tsx';
import { DropZone } from './components/panels/DropZone.tsx';
import { Preview } from './components/preview/Preview.tsx';
import { HomeScreen } from './components/home/HomeScreen.tsx';
import { Timeline } from './components/timeline/Timeline.tsx';
import { TouchTimeline } from './components/timeline/TouchTimeline.tsx';
import { Tooltip } from './components/ui/Tooltip.tsx';
import { pause } from './engine/playback.ts';
import { useCompact } from './hooks/useMediaQuery.ts';
import { useShortcuts } from './hooks/useShortcuts.ts';
import { Logo } from './components/ui/Logo.tsx';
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
  const status = useStore(account, (state) => state.status);
  const required = useStore(account, (state) => state.required);
  const editing = useStore(ui, (state) => state.view === 'editor');
  const locked = required && status === 'out';
  const light = locked || !editing;
  const sky = useStore(ui, (state) => state.homeTab === 'edit') && !locked && !editing;
  useLayoutEffect(() => {
    const page = document.documentElement;
    page.classList.toggle('light', light);
    page.style.background = light ? '#ffffff' : '#1a1a1a';
    // Colours the phone's status bar to match.
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sky ? '#070d27' : light ? '#ffffff' : '#1a1a1a');
  }, [light, sky]);
  // Showing the app first would flash it to people who must log in.
  if (status === 'checking') return <div className="grid h-dvh place-items-center bg-stage"><Logo size={72} /></div>;
  return locked ? <LoginGate /> : <Studio />;
}

function Studio() {
  const compact = useCompact();
  const view = useStore(ui, (state) => state.view);
  useShortcuts();
  // Logging out in another tab closes this screen, and must not leave sound playing behind it.
  useEffect(() => pause, []);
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
      <WorkingNote />
      <Dialogs />
      <DropZone />
      <Tour />
      <Tooltip />
    </div>
  );
}
