import { useEffect } from 'react';
import { useCompact } from '../../hooks/useMediaQuery.ts';
import { preferences } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import { Dialogs } from '../dialogs/Dialogs.tsx';
import { Inspector } from '../inspector/Inspector.tsx';
import { Tour } from '../onboarding/Tour.tsx';
import { DropZone } from '../panels/DropZone.tsx';
import { Preview } from '../preview/Preview.tsx';
import { Timeline } from '../timeline/Timeline.tsx';
import { TouchTimeline } from '../timeline/TouchTimeline.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { CompactBar, CompactSheet } from './CompactBar.tsx';
import { Sidebar } from './Sidebar.tsx';
import { CompactTopBar, TopBar } from './TopBar.tsx';
import { WorkingNote } from './WorkingNote.tsx';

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

export default function Editor() {
  const compact = useCompact();
  // After the editor is on screen, because the tour points at parts of it.
  useEffect(() => {
    if (!preferences.get().tourSeen) ui.set({ tour: true });
  }, []);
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
