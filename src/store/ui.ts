import { createStore } from './createStore.ts';

export type PanelId =
  | 'media' | 'audio' | 'text' | 'stickers' | 'effects'
  | 'transitions' | 'filters' | 'captions' | 'templates' | 'ai';
export type DialogId = 'settings' | 'export' | 'shortcuts' | 'media';
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed';

interface UiState {
  view: 'editor' | 'projects';
  /** False after the open project is deleted, until another is opened. */
  hasProject: boolean;
  panel: PanelId;
  dialog: DialogId | null;
  /** The file shown in the media dialog. */
  mediaId: string | null;
  /** Phone layout only: which sheet covers the lower half of the screen. */
  sheet: 'panel' | 'properties' | null;
  tour: boolean;
  saveStatus: SaveStatus;
}

export const ui = createStore<UiState>({ view: 'editor', hasProject: true, panel: 'media', dialog: null, mediaId: null, sheet: null, tour: false, saveStatus: 'saved' });
