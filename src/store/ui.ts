import type { ToolId } from '../components/home/tools.ts';
import { createStore } from './createStore.ts';

export type PanelId =
  | 'media' | 'audio' | 'text' | 'stickers' | 'effects'
  | 'transitions' | 'filters' | 'captions';
export type HomeTab = 'edit' | 'templates' | 'ai' | 'library' | 'me';
export type HomeSheet = 'photo' | 'all' | 'shoot' | 'record' | 'clipper' | 'space' | 'desktop' | 'text' | 'soon';
export type DialogId = 'settings' | 'export' | 'shortcuts' | 'media' | 'autoCaptions';
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed';

/** A tool on the phone toolbar that shows part of the properties. */
export interface Focus {
  title: string;
  /** Headings of the sections it shows. */
  sections: string[];
}

interface UiState {
  view: 'editor' | 'home';
  homeTab: HomeTab;
  homeSheet: HomeSheet | null;
  /** The tool explained in the `soon` sheet. */
  soonTool: ToolId | null;
  templateGroup: 'social' | 'marketing';
  /** A new project is being made, so another cannot be started. */
  starting: boolean;
  /** Why starting failed. */
  problem: string;
  /** Something longer going on in the editor, in words. */
  working: string | null;
  /** What the export screen offers first. */
  exportKind: 'video' | 'image';
  /** False until a project is opened. */
  hasProject: boolean;
  panel: PanelId;
  dialog: DialogId | null;
  /** The file shown in the media dialog. */
  mediaId: string | null;
  /** Phone layout only: which sheet covers the lower half of the screen. */
  sheet: 'panel' | 'properties' | null;
  /** Phone layout only: the one group of properties to show. Null shows all of them. */
  focus: Focus | null;
  tour: boolean;
  saveStatus: SaveStatus;
}

export const ui = createStore<UiState>({ view: 'home', homeTab: 'edit', homeSheet: null, soonTool: null, templateGroup: 'social', starting: false, problem: '', working: null, exportKind: 'video', hasProject: false, panel: 'media', dialog: null, mediaId: null, sheet: null, focus: null, tour: false, saveStatus: 'saved' });

export const openProperties = (focus: Focus | null = null): void => ui.set({ sheet: 'properties', focus });
export const openPanel = (panel: PanelId): void => ui.set({ sheet: 'panel', panel });
