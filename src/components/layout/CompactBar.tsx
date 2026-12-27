import { ArrowUpDown, Check, ChevronLeft, Copy, Crop, Film, Gauge, Layers, Move, PaintBucket, Proportions, Scissors, Settings2, SlidersHorizontal, SquarePen, Trash2, Type, Volume2, WandSparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { findClip, isClipLocked, isOverlay, pictureUnder } from '../../core/operations.ts';
import { isPicture, isTimed } from '../../core/source.ts';
import { playback, seek } from '../../engine/playback.ts';
import { splitAtPlayhead } from '../../hooks/useShortcuts.ts';
import { useSplitReason } from '../../hooks/useSplitReason.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, getProject, selectedClipId, selectedTrackId, selectProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import { openPanel, openProperties, ui } from '../../store/ui.ts';
import type { PanelId } from '../../store/ui.ts';
import type { Clip } from '../../types/project.ts';
import { Inspector } from '../inspector/Inspector.tsx';
import { importAndAdd } from '../panels/addToTimeline.ts';
import { CATEGORIES } from '../panels/categories.ts';
import { FilePicker } from '../panels/ImportButton.tsx';
import { ToolPanel } from '../panels/ToolPanel.tsx';
import { ShownSections } from '../ui/controls.tsx';

const BUTTON = 'flex h-16 min-w-17 shrink-0 flex-col items-center justify-center gap-1.5 px-1 text-xs whitespace-nowrap';

function BarButton({ icon: Icon, label, onClick, disabledReason }: { icon: LucideIcon; label: string; onClick: () => void; disabledReason?: string | false }) {
  return (
    <button type="button" aria-disabled={Boolean(disabledReason) || undefined} data-tip={disabledReason || undefined} onClick={() => !disabledReason && onClick()} className={`${BUTTON} ${disabledReason ? 'text-dim/40' : 'text-ink/85 active:text-gold'}`}>
      <Icon size={22} strokeWidth={1.75} aria-hidden />
      {label}
    </button>
  );
}

/** Opens one group of properties on its own. */
function FocusButton({ icon, label, sections, before }: { icon: LucideIcon; label: string; sections: string[]; before?: () => void }) {
  return <BarButton icon={icon} label={label} onClick={() => { before?.(); openProperties({ title: label, sections }); }} />;
}

function PanelButton({ id, before, disabledReason }: { id: PanelId; before?: () => void; disabledReason?: string | false }) {
  const category = CATEGORIES.find((item) => item.id === id);
  return category && <BarButton icon={category.icon} label={category.label} disabledReason={disabledReason} onClick={() => { before?.(); openPanel(id); }} />;
}

/** Selects the video or image on screen, or goes to the nearest one, so tools always have something to change. */
function pickPicture(): void {
  const project = getProject();
  const { tick } = playback.get();
  const distance = (clip: Clip) => Math.min(Math.abs(clip.start - tick), Math.abs(clip.start + clip.duration - tick));
  const clip = pictureUnder(project, tick) ?? project.clips.filter(isPicture).sort((a, b) => distance(a) - distance(b))[0];
  if (!clip) return;
  if (tick < clip.start || tick >= clip.start + clip.duration) seek(clip.start);
  actions.select({ type: 'clip', id: clip.id });
}

function ProjectTools() {
  const hasPicture = useStore(editor, (state) => selectProject(state).clips.some(isPicture));
  const needsPicture = !hasPicture && 'Add a video or image first';
  const toCanvas = () => actions.select(null);
  return (
    <>
      <BarButton icon={Scissors} label="Edit" onClick={pickPicture} disabledReason={needsPicture} />
      <PanelButton id="audio" />
      <PanelButton id="text" />
      <PanelButton id="effects" before={pickPicture} disabledReason={needsPicture} />
      <FilePicker accept="video/*,image/*,.mov" multiple label="Overlay" onFiles={(files) => void importAndAdd(files, 'overlay')} className={`relative text-ink/85 active:text-gold ${BUTTON}`}>
        <Layers size={22} strokeWidth={1.75} aria-hidden />
        Overlay
      </FilePicker>
      <PanelButton id="captions" />
      <PanelButton id="filters" before={pickPicture} disabledReason={needsPicture} />
      <BarButton icon={SlidersHorizontal} label="Adjust" disabledReason={needsPicture} onClick={() => { pickPicture(); openProperties({ title: 'Adjust', sections: ['Colour'] }); }} />
      <PanelButton id="stickers" />
      <FocusButton icon={Proportions} label="Aspect ratio" sections={['Format', 'Frame rate']} before={toCanvas} />
      <FocusButton icon={PaintBucket} label="Background" sections={['Background']} before={toCanvas} />
      <PanelButton id="media" />
    </>
  );
}

function ClipTools({ clip }: { clip: Clip }) {
  const locked = useStore(editor, (state) => isClipLocked(selectProject(state), clip));
  const overlay = useStore(editor, (state) => isOverlay(selectProject(state), clip));
  const splitReason = useSplitReason();
  const reason = locked && 'Unlock the track to edit this clip';
  const picture = isPicture(clip);
  return (
    <>
      <button type="button" aria-label="Done" onClick={() => actions.select(null)} className="sticky left-0 z-10 grid h-16 w-10 shrink-0 place-items-center bg-hover text-ink">
        <ChevronLeft size={20} aria-hidden />
      </button>
      <BarButton icon={Scissors} label="Split" onClick={splitAtPlayhead} disabledReason={splitReason} />
      {clip.kind === 'text' && <FocusButton icon={Type} label="Edit text" sections={['Text']} />}
      {clip.kind === 'text' && <FocusButton icon={SquarePen} label="Style" sections={['Style']} />}
      {clip.kind === 'sticker' && <FocusButton icon={SquarePen} label="Shape" sections={['Shape', 'Position']} />}
      {isTimed(clip) && <FocusButton icon={Gauge} label="Speed" sections={['Speed']} />}
      {isTimed(clip) && <FocusButton icon={Volume2} label="Volume" sections={['Sound']} />}
      <BarButton icon={Trash2} label="Delete" onClick={() => actions.removeClip(clip.id)} disabledReason={reason} />
      {clip.kind !== 'audio' && <FocusButton icon={WandSparkles} label="Animate" sections={['Animation']} />}
      {picture && (
        <>
          <PanelButton id="filters" />
          <FocusButton icon={SlidersHorizontal} label="Adjust" sections={['Colour']} />
          <PanelButton id="effects" />
          <FocusButton icon={Crop} label="Crop" sections={['Crop']} />
          <PanelButton id="transitions" />
        </>
      )}
      {clip.kind !== 'audio' && <FocusButton icon={Move} label="Position" sections={['Size in frame', 'Position']} />}
      {picture && <BarButton icon={overlay ? Film : ArrowUpDown} label={overlay ? 'To main video' : 'To overlay'} onClick={() => actions.switchLayer(clip.id)} disabledReason={reason} />}
      <BarButton icon={Copy} label="Duplicate" onClick={() => actions.duplicateClip(clip.id)} disabledReason={reason} />
      <BarButton icon={Settings2} label="All options" onClick={() => openProperties()} />
    </>
  );
}

/** Phone toolbar: tools for the project, or for the selected clip. */
export function CompactBar() {
  const clip = useStore(editor, (state) => findClip(selectProject(state), selectedClipId(state)));
  const importing = useStore(library, (state) => state.importing[0]);
  return (
    <div className="relative shrink-0 border-t border-line pb-[env(safe-area-inset-bottom)]">
      {importing !== undefined && <p role="status" className="absolute bottom-full left-2 mb-2 max-w-[70%] truncate rounded-full bg-raised px-3 py-1.5 text-sm">Opening {importing}…</p>}
      {/* Keyed so that each set of tools starts from its beginning. */}
      <nav key={clip?.id ?? 'project'} aria-label="Editing tools" data-tour="tools" className="flex overflow-x-auto scrollbar-none">
        {clip ? <ClipTools clip={clip} /> : <ProjectTools />}
      </nav>
    </div>
  );
}

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const close = () => ui.set({ sheet: null });
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-label={title} onKeyDown={(event) => event.key === 'Escape' && close()} className="fixed inset-x-0 bottom-0 z-30 flex h-[43dvh] flex-col rounded-t-2xl bg-panel pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_var(--color-line)] outline-none landscape:left-1/2 landscape:h-[calc(100dvh-48px)] landscape:rounded-none">
      <div className="flex shrink-0 items-center justify-between py-1.5 pr-2 pl-4 font-medium">
        {title}
        <button type="button" aria-label="Close" onClick={close} className="grid size-10 place-items-center rounded-full text-gold active:bg-raised"><Check size={22} aria-hidden /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

/** Covers the timeline, never the preview, so changes stay visible while editing. */
export function CompactSheet() {
  const sheet = useStore(ui, (state) => state.sheet);
  const panel = useStore(ui, (state) => state.panel);
  const focus = useStore(ui, (state) => state.focus);
  const onTrack = useStore(editor, (state) => selectedTrackId(state) !== null);
  const clipId = useStore(editor, selectedClipId);
  // A tool for one clip has nothing to show once that clip is gone.
  const orphaned = sheet === 'properties' && focus !== null && !clipId && !focus.sections.some((section) => ['Format', 'Background'].includes(section));
  useEffect(() => {
    if (orphaned) ui.set({ sheet: null });
  }, [orphaned]);
  if (orphaned || !sheet) return null;
  if (sheet === 'panel') return <Sheet key={panel} title={CATEGORIES.find((item) => item.id === panel)?.label ?? 'Tools'}><ToolPanel /></Sheet>;
  return (
    <Sheet key={focus?.title ?? 'all'} title={focus?.title ?? (onTrack ? 'Track' : clipId ? 'All options' : 'Project')}>
      <ShownSections value={focus?.sections ?? null}><Inspector /></ShownSections>
    </Sheet>
  );
}
