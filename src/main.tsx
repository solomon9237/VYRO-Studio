import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './index.css';
import { startMedia } from './engine/playback.ts';
import { startSession } from './storage/session.ts';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Restore first, so the saved project never flashes in after an empty one.
void startSession().finally(() => {
  startMedia();
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
