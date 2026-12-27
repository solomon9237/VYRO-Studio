import * as ops from '../core/operations.ts';
import type { Line } from '../core/captions.ts';
import { createProject } from '../core/project.ts';
import { closeGaps } from '../core/ripple.ts';
import type { MediaAsset, Project, TrackKind, Transition } from '../types/project.ts';
import { createStore } from './createStore.ts';
import { amend, closeGesture, record, redo, startHistory, undo } from './history.ts';
import type { History } from './history.ts';
import { preferences } from './preferences.ts';

export interface Selection {
  type: 'clip' | 'track';
  id: string;
}

interface EditorState {
  history: History<Project>;
  selection: Selection | null;
}

export const editor = createStore<EditorState>({ history: startHistory(createProject()), selection: null });

export const getProject = (): Project => editor.get().history.present;
export const selectProject = (state: EditorState): Project => state.history.present;

/** Undo can remove the selected item, so a selection only counts while its target exists. */
export function selectedClipId(state: EditorState): string | null {
  const { selection } = state;
  return selection?.type === 'clip' && ops.findClip(state.history.present, selection.id) ? selection.id : null;
}

export function selectedTrackId(state: EditorState): string | null {
  const { selection } = state;
  return selection?.type === 'track' && ops.findTrack(state.history.present, selection.id) ? selection.id : null;
}

const tidy = (before: Project, next: Project): Project =>
  (preferences.get().closeGaps && next.clips !== before.clips ? closeGaps(before, next) : next);

function apply(next: Project, gesture: string | null = null, selection = editor.get().selection): void {
  const { history } = editor.get();
  editor.set({ history: record(history, tidy(history.present, next), gesture, Date.now()), selection });
}

export const actions = {
  load: (project: Project) => editor.set({ history: startHistory(project), selection: null }),
  undo: () => editor.set({ history: undo(editor.get().history) }),
  redo: () => editor.set({ history: redo(editor.get().history) }),
  select: (selection: Selection | null) => editor.set({ selection }),

  rename: (name: string) => {
    const project = getProject();
    const trimmed = name.trim();
    if (trimmed && trimmed !== project.name) apply({ ...project, name: trimmed });
  },
  setFrameRate: (frameRate: Project['frameRate']) => {
    const project = getProject();
    if (frameRate !== project.frameRate) apply({ ...project, frameRate });
  },
  setCanvas: (patch: Partial<Project['canvas']>, gesture?: string) => apply(ops.updateCanvas(getProject(), patch), gesture),

  addText: (at: number, style: ops.TextStyle) => {
    const { project, clipId } = ops.addTextClip(getProject(), at, style);
    apply(project, null, { type: 'clip', id: clipId });
  },
  updateText: (id: string, patch: ops.TextPatch, gesture?: string) => apply(ops.updateText(getProject(), id, patch), gesture),
  updateTransform: (id: string, patch: Parameters<typeof ops.updateTransform>[2], tick: number, gesture?: string) =>
    apply(ops.updateTransform(getProject(), id, patch, tick), gesture),
  toggleKeyframe: (id: string, tick: number) => apply(ops.toggleKeyframe(getProject(), id, tick)),
  clearKeyframes: (id: string, tick: number) => apply(ops.clearKeyframes(getProject(), id, tick)),
  setTransition: (id: string, transition: Transition | null, gesture?: string) => apply(ops.setTransition(getProject(), id, transition), gesture),
  setAllTransitions: (trackId: string, transition: Transition | null) => apply(ops.setAllTransitions(getProject(), trackId, transition)),
  addSticker: (at: number, symbol: string) => {
    const { project, clipId } = ops.addSticker(getProject(), at, symbol);
    apply(project, null, { type: 'clip', id: clipId });
  },
  addCaptions: (lines: Line[], style: ops.TextStyle) => apply(ops.addCaptions(getProject(), lines, style)),
  replaceCaptions: (lines: Line[], style: ops.TextStyle) => apply(ops.replaceCaptions(getProject(), lines, style), null, null),
  styleCaptions: (patch: ops.TextPatch) => apply(ops.styleCaptions(getProject(), patch)),
  copyCaptionLook: (id: string) => apply(ops.copyCaptionLook(getProject(), id)),
  setTiming: (id: string, timing: Parameters<typeof ops.setClipTiming>[2]) => apply(ops.setClipTiming(getProject(), id, timing)),
  /** Puts a whole new arrangement on the timeline, as one undo step. */
  replace: (next: Project) => apply(next, null, null),
  removeClip: (id: string) => {
    const next = ops.removeClip(getProject(), id);
    if (next !== getProject()) apply(next, null, null);
  },
  duplicateClip: (id: string) => {
    const result = ops.duplicateClip(getProject(), id);
    if (result) apply(result.project, null, { type: 'clip', id: result.clipId });
  },

  /** Not an undo step: undoing an edit should never make an imported file vanish. */
  addAsset: (asset: MediaAsset) => editor.set({ history: amend(editor.get().history, (project) => ops.addAsset(project, asset)) }),
  /** For a replaced file, whose size and length are facts rather than edits. */
  correctAsset: (id: string, facts: Partial<Omit<MediaAsset, 'id' | 'kind'>>) =>
    editor.set({ history: amend(editor.get().history, (project) => ops.updateAsset(project, id, facts)) }),
  renameAsset: (id: string, name: string) => name.trim() && apply(ops.updateAsset(getProject(), id, { name: name.trim() })),
  removeAsset: (id: string) => apply(ops.removeAsset(getProject(), id)),
  /** Returns where the clip landed, so the caller can show it. */
  addMedia: (at: number, assetId: string, overlay: boolean): number | null => {
    const result = ops.addMediaClip(getProject(), at, assetId, overlay);
    if (!result) return null;
    apply(result.project, null, { type: 'clip', id: result.clipId });
    return ops.findClip(getProject(), result.clipId)?.start ?? null;
  },

  dropMedia: (assetId: string, trackId: string, start: number) => {
    const result = ops.dropMediaClip(getProject(), assetId, trackId, start);
    if (result) apply(result.project, null, { type: 'clip', id: result.clipId });
  },
  updateClip: (id: string, patch: ops.ClipPatch, gesture?: string) => apply(ops.updateClip(getProject(), id, patch), gesture),
  setSpeed: (id: string, speed: number) => apply(ops.setSpeed(getProject(), id, speed)),
  separateSound: (id: string) => {
    const result = ops.separateSound(getProject(), id);
    if (result) apply(result.project, null, { type: 'clip', id: result.clipId });
  },
  joinNext: (id: string) => apply(ops.joinNext(getProject(), id)),
  splitClip: (id: string, at: number) => {
    const result = ops.splitClip(getProject(), id, at);
    if (result) apply(result.project, null, { type: 'clip', id: result.clipId });
  },
  trimClip: (id: string, edge: 'start' | 'end', to: number) => apply(ops.trimClip(getProject(), id, edge, to)),

  /** Shows a drag as it happens. However long it lasts, the whole drag is one undo step. */
  drag: (next: Project, gesture: string) =>
    editor.set({ history: record(editor.get().history, next, gesture, Date.now(), Infinity) }),
  /** `before` is the project as it was when the drag began. */
  endDrag: (before: Project, gesture: string) => {
    actions.drag(tidy(before, getProject()), gesture);
    editor.set({ history: closeGesture(editor.get().history) });
  },

  switchLayer: (id: string) => apply(ops.switchLayer(getProject(), id)),
  shiftTrack: (id: string, by: -1 | 1) => apply(ops.shiftTrack(getProject(), id, by)),
  addTrack: (kind: TrackKind) => {
    const { project, trackId } = ops.addTrack(getProject(), kind);
    apply(project, null, { type: 'track', id: trackId });
  },
  updateTrack: (id: string, patch: Parameters<typeof ops.updateTrack>[2]) => apply(ops.updateTrack(getProject(), id, patch)),
  removeTrack: (id: string) => {
    const next = ops.removeTrack(getProject(), id);
    if (next !== getProject()) apply(next, null, null);
  },
};
