import { createStore } from './createStore.ts';

export type PanelId =
  | 'media' | 'audio' | 'text' | 'stickers' | 'effects'
  | 'transitions' | 'filters' | 'captions' | 'templates' | 'ai';
export type DialogId = 'settings' | 'export' | 'shortcuts';
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed';

interface UiState {
  panel: PanelId;
  dialog: DialogId | null;
  /** Phone layout only: which sheet covers the lower half of the screen. */
  sheet: 'panel' | 'properties' | null;
  tour: boolean;
  saveStatus: SaveStatus;
}

export const ui = createStore<UiState>({ panel: 'text', dialog: null, sheet: null, tour: false, saveStatus: 'saved' });
