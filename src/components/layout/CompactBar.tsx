import { Copy, Scissors, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { splitAtPlayhead } from '../../hooks/useShortcuts.ts';
import { useSplitReason } from '../../hooks/useSplitReason.ts';
import { isPicture } from '../../core/source.ts';
import { findClip, isClipLocked } from '../../core/operations.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectedClipId, selectedTrackId, selectProject } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import { Inspector } from '../inspector/Inspector.tsx';
import { CATEGORIES } from '../panels/categories.ts';
import { ToolPanel } from '../panels/ToolPanel.tsx';
import { IconButton } from '../ui/controls.tsx';

function BarButton({ icon: Icon, label, onClick, disabledReason }: { icon: LucideIcon; label: string; onClick: () => void; disabledReason?: string | false }) {
  return (
    <button type="button" aria-disabled={Boolean(disabledReason) || undefined} data-tip={disabledReason || undefined} onClick={() => !disabledReason && onClick()} className={`flex h-14 min-w-17 flex-col items-center justify-center gap-1 text-xs ${disabledReason ? 'text-dim/40' : 'text-dim active:text-gold'}`}>
      <Icon size={20} aria-hidden />
      {label}
    </button>
  );
}

/** Phone toolbar: tools normally, clip actions while a clip is selected. */
export function CompactBar() {
  const clipId = useStore(editor, selectedClipId);
  const locked = useStore(editor, (state) => {
    const project = selectProject(state);
    const clip = findClip(project, selectedClipId(state));
    return clip ? isClipLocked(project, clip) : false;
  });
  const picture = useStore(editor, (state) => {
    const clip = findClip(selectProject(state), selectedClipId(state));
    return clip !== undefined && isPicture(clip);
  });
  const splitReason = useSplitReason();
  const reason = locked && 'Unlock the track to edit this clip';
  return (
    <nav aria-label="Editing tools" data-tour="tools" className="flex shrink-0 overflow-x-auto border-t border-line pb-[env(safe-area-inset-bottom)] scrollbar-none">
      {clipId ? (
        <>
          <BarButton icon={X} label="Done" onClick={() => actions.select(null)} />
          <BarButton icon={SlidersHorizontal} label="Edit" onClick={() => ui.set({ sheet: 'properties' })} />
          <BarButton icon={Scissors} label="Split" onClick={splitAtPlayhead} disabledReason={splitReason} />
          {picture && ['filters', 'effects', 'transitions'].map((id) => {
            const category = CATEGORIES.find((item) => item.id === id);
            return category && <BarButton key={id} icon={category.icon} label={category.label} onClick={() => ui.set({ panel: category.id, sheet: 'panel' })} />;
          })}
          <BarButton icon={Copy} label="Duplicate" onClick={() => actions.duplicateClip(clipId)} disabledReason={reason} />
          <BarButton icon={Trash2} label="Delete" onClick={() => actions.removeClip(clipId)} disabledReason={reason} />
        </>
      ) : (
        <>
          <BarButton icon={SlidersHorizontal} label="Canvas" onClick={() => { actions.select(null); ui.set({ sheet: 'properties' }); }} />
          {CATEGORIES.map(({ id, label, icon }) => (
            <BarButton key={id} icon={icon} label={label} onClick={() => ui.set({ panel: id, sheet: 'panel' })} />
          ))}
        </>
      )}
    </nav>
  );
}

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const close = () => ui.set({ sheet: null });
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-label={title} onKeyDown={(event) => event.key === 'Escape' && close()} className="fixed inset-x-0 bottom-0 z-30 flex h-[43dvh] flex-col rounded-t-xl border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] outline-none landscape:left-1/2 landscape:h-[calc(100dvh-52px)] landscape:rounded-none landscape:border-l">
      <div className="flex shrink-0 items-center justify-between border-b border-line py-1 pr-2 pl-4 text-sm font-medium">
        {title}
        <IconButton icon={X} label="Close" onClick={close} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

/** Covers the timeline, never the preview, so changes stay visible while editing. */
export function CompactSheet() {
  const sheet = useStore(ui, (state) => state.sheet);
  const panel = useStore(ui, (state) => state.panel);
  const onTrack = useStore(editor, (state) => selectedTrackId(state) !== null);
  const onClip = useStore(editor, (state) => selectedClipId(state) !== null);
  if (sheet === 'panel') return <Sheet key={panel} title={CATEGORIES.find((item) => item.id === panel)?.label ?? 'Tools'}><ToolPanel /></Sheet>;
  if (sheet === 'properties') return <Sheet title={onTrack ? 'Track' : onClip ? 'Clip' : 'Canvas'}><Inspector /></Sheet>;
  return null;
}
