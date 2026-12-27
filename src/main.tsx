import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { account, startAccount } from './account/account.ts';
import { App } from './App.tsx';
import { ErrorScreen } from './components/ErrorScreen.tsx';
import './index.css';
import { listenForInstall } from './components/settings/install.ts';
import { startMedia } from './engine/playback.ts';
import { startSession } from './storage/session.ts';
import { keepUpToDate } from './update.ts';

listenForInstall();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// check-browser.js explains the problem instead.
if (!document.documentElement.hasAttribute('data-too-old')) {
  // Restore first, so the saved project never flashes in after an empty one.
  void startSession().finally(() => {
    keepUpToDate();
    startMedia();
    void startAccount().catch((error: unknown) => {
      console.error('Accounts could not start', error);
      if (account.get().status === 'checking') account.set({ status: 'off' });
    });
    // Clears the message from check-browser.js if loading was slow.
    root.replaceChildren();
    createRoot(root).render(
      <StrictMode>
        <ErrorScreen>
          <App />
        </ErrorScreen>
      </StrictMode>,
    );
  });
}
