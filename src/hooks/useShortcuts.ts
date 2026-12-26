import { useEffect } from 'react';
import { projectDuration } from '../core/operations.ts';
import { ticksPerFrame, TICKS_PER_SECOND } from '../core/time.ts';
import { pause, playback, seek, stepFrames, togglePlay } from '../engine/playback.ts';
import { saveNow } from '../storage/autosave.ts';
import { actions, editor, getProject, selectedClipId } from '../store/editor.ts';
import { ui } from '../store/ui.ts';

export const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl+';

export const SHORTCUTS: [keys: string, action: string][] = [
  ['Space', 'Play or pause'],
  ['← →', 'Previous or next frame'],
  ['Shift+← →', 'Back or forward one second'],
  ['Home, End', 'Go to start or end'],
  [`${MOD}Z`, 'Undo'],
  [`${MOD}${isMac ? '⇧' : 'Shift+'}Z`, 'Redo'],
  [`${MOD}S`, 'Save'],
  [`${MOD}D`, 'Duplicate selected clip'],
  ['Delete', 'Delete selected clip'],
  ['Esc', 'Clear selection'],
  ['?', 'Show shortcuts'],
];

export function goToEnd(): void {
  const project = getProject();
  seek(Math.max(0, projectDuration(project) - ticksPerFrame(project.frameRate)));
}

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 's') {
        event.preventDefault();
        void saveNow();
        return;
      }
      if (ui.get().dialog || ui.get().tour) return;
      // Text boxes keep every key. Sliders and menus keep plain keys but still allow Undo.
      const isControl = target.matches('input[type="range"], input[type="checkbox"], input[type="color"], select');
      if (isControl ? !mod : target.matches('input, textarea')) return;

      const clip = selectedClipId(editor.get());
      const run = (action: () => void) => { event.preventDefault(); action(); };

      if (mod) {
        if (key === 'z') run(event.shiftKey ? actions.redo : actions.undo);
        else if (key === 'y') run(actions.redo);
        else if (key === 'd') run(() => clip && actions.duplicateClip(clip));
        return;
      }
      const direction = key === 'arrowleft' ? -1 : 1;
      switch (key) {
        case ' ':
          // A focused button still answers to Space for keyboard users.
          if (!target.matches('button:focus-visible')) run(togglePlay);
          break;
        case 'arrowleft':
        case 'arrowright':
          run(() => (event.shiftKey ? seek(playback.get().tick + direction * TICKS_PER_SECOND) : stepFrames(direction)));
          break;
        case 'home': run(() => seek(0)); break;
        case 'end': run(goToEnd); break;
        case 'delete':
        case 'backspace': if (clip) run(() => actions.removeClip(clip)); break;
        case 'escape': actions.select(null); break;
        case '?': run(() => { pause(); ui.set({ dialog: 'shortcuts' }); }); break;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
