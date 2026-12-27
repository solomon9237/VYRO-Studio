import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { account } from './account/account.ts';
import { LoginGate } from './components/account/AccountScreen.tsx';
import { Dialogs, loadDialogs } from './components/dialogs/Dialogs.tsx';
import { HomeScreen } from './components/home/HomeScreen.tsx';
import { Tooltip } from './components/ui/Tooltip.tsx';
import { pause } from './engine/playback.ts';
import { useShortcuts } from './hooks/useShortcuts.ts';
import { Logo } from './components/ui/Logo.tsx';
import { useStore } from './store/createStore.ts';
import { ui } from './store/ui.ts';

// The editor is most of the code, so it arrives while the home screen is already in use.
const loadEditor = () => import('./components/layout/Editor.tsx');
const Editor = lazy(loadEditor);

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
  const view = useStore(ui, (state) => state.view);
  useShortcuts();
  useEffect(() => {
    // A failure here is not shown, because opening a project asks again.
    const timer = setTimeout(() => void Promise.all([loadEditor(), loadDialogs()]).catch(() => undefined), 300);
    return () => clearTimeout(timer);
  }, []);
  // Logging out in another tab closes this screen, and must not leave sound playing behind it.
  useEffect(() => pause, []);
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
    <Suspense fallback={<div className="grid h-dvh place-items-center bg-panel"><Logo size={72} /></div>}>
      <Editor />
    </Suspense>
  );
}
