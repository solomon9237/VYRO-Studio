import { findClip, isClipLocked } from '../../core/operations.ts';
import { isPicture } from '../../core/source.ts';
import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { clipBefore, transitionTarget } from '../../core/transitions.ts';
import { play, seek } from '../../engine/playback.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, getProject, selectedClipId, selectProject } from '../../store/editor.ts';
import type { TransitionKind } from '../../types/project.ts';
import { Button, Slider } from '../ui/controls.tsx';

const KINDS: [TransitionKind | null, string][] = [
  [null, 'None'], ['dissolve', 'Dissolve'], ['fade', 'Fade'], ['slide', 'Slide'], ['wipe', 'Wipe'], ['zoom', 'Zoom'], ['blur', 'Blur'],
];
const USUAL = 0.6 * TICKS_PER_SECOND;

export function TransitionsPanel() {
  const project = useStore(editor, selectProject);
  const target = transitionTarget(project, useStore(editor, selectedClipId));
  if ('reason' in target) return <p className="text-sm text-dim">{target.reason}</p>;
  const clip = findClip(project, target.clipId);
  const before = clip && clipBefore(project, clip);
  if (!clip || !isPicture(clip) || !before) return null;
  const { transition } = clip;
  const locked = isClipLocked(project, clip);
  const longest = Math.min(3, toSeconds(Math.min(clip.duration, before.duration)));

  const choose = (kind: TransitionKind | null) => {
    actions.setTransition(clip.id, kind && { kind, duration: transition?.duration ?? USUAL });
    if (!kind) return;
    // Show it straight away: nobody can picture a "wipe" from its name.
    const cut = findClip(getProject(), clip.id)?.start ?? clip.start;
    seek(Math.max(0, cut - TICKS_PER_SECOND / 2));
    void play();
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 max-lg:grid-cols-4">
        {KINDS.map(([kind, label]) => {
          const active = (transition?.kind ?? null) === kind;
          return <button key={label} type="button" disabled={locked} aria-pressed={active} onClick={() => choose(kind)} className={`min-h-11 rounded-md text-sm disabled:opacity-50 ${active ? 'bg-hover text-gold' : 'bg-raised text-dim hover:text-ink'}`}>{label}</button>;
        })}
      </div>
      {transition && (
        <Slider label="Length" value={Math.min(longest, toSeconds(transition.duration))} min={0.1} max={longest} step={0.1} decimals={1} unit=" s" disabled={locked} onCommit={(seconds) => actions.setTransition(clip.id, { ...transition, duration: Math.round(seconds * TICKS_PER_SECOND) }, `${clip.id}.transition`)} />
      )}
      <Button disabled={locked} onClick={() => actions.setAllTransitions(clip.trackId, transition)}>{transition ? 'Use on every cut of this track' : 'Remove from every cut of this track'}</Button>
      {locked && <p className="text-sm text-gold">Unlock the track to edit this clip.</p>}
    </div>
  );
}
