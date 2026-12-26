import { ChevronLeft, ChevronRight, Diamond } from 'lucide-react';
import { hasKeyframe } from '../../core/operations.ts';
import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { CENTRED, transformAt } from '../../core/visual.ts';
import type { VisibleClip } from '../../core/visual.ts';
import { playback, seek } from '../../engine/playback.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import type { AnimationKind, Clip, Transform } from '../../types/project.ts';
import { Button, Fold, IconButton, NumberField, Row, Section, Select, Slider } from '../ui/controls.tsx';

const DAY = 86_400;

export const LockedNote = () => (
  <p className="border-b border-line px-4 py-3 text-sm text-gold">This track is locked. Unlock it to edit the clip.</p>
);

/** The moment that position changes apply to. Follows the playhead only when keyframes make it matter. */
function useMoment(clip: VisibleClip): number {
  const moving = clip.keyframes.length > 0;
  return useStore(playback, ({ tick, playing }) => (moving && !playing ? tick : clip.start));
}

export function PositionSection({ clip, locked }: { clip: VisibleClip; locked: boolean }) {
  const project = useStore(editor, selectProject);
  const moment = useMoment(clip);
  const transform = transformAt(clip, moment);
  const { tick } = playback.get();
  // A slider drag shares one gesture name, so it undoes in one step.
  const move = (key: keyof Transform, divide = 1) => (value: number) =>
    actions.updateTransform(clip.id, { [key]: value / divide }, playback.get().tick, `${clip.id}.${key}`);
  const inClip = tick >= clip.start && tick < clip.start + clip.duration;
  const here = clip.keyframes.length > 0 && inClip && hasKeyframe(project, clip, moment);
  const jump = (direction: -1 | 1) => {
    const at = playback.get().tick - clip.start;
    const times = clip.keyframes.map((keyframe) => keyframe.at).filter((time) => time >= 0 && time < clip.duration);
    const target = direction === 1 ? times.find((time) => time > at) : times.findLast((time) => time < at);
    if (target !== undefined) seek(clip.start + target);
  };
  return (
    <Section title="Position">
      <Slider label="Horizontal" value={transform.x * 100} min={-100} max={100} unit="%" disabled={locked} onCommit={move('x', 100)} />
      <Slider label="Vertical" value={transform.y * 100} min={-100} max={100} unit="%" disabled={locked} onCommit={move('y', 100)} />
      <Slider label="Scale" value={transform.scale * 100} min={10} max={400} unit="%" disabled={locked} onCommit={move('scale', 100)} />
      <Slider label="Rotation" value={transform.rotation} min={-180} max={180} unit="°" disabled={locked} onCommit={move('rotation')} />
      <Slider label="Opacity" value={transform.opacity * 100} min={0} max={100} unit="%" disabled={locked} onCommit={move('opacity', 100)} />
      <Button disabled={locked} onClick={() => actions.updateTransform(clip.id, CENTRED, playback.get().tick)}>Reset position</Button>
      <div className="flex items-center gap-1 pt-1">
        <IconButton icon={ChevronLeft} label="Previous keyframe" onClick={() => jump(-1)} disabledReason={clip.keyframes.length === 0 && 'No keyframes yet'} />
        <div className="flex-1 *:w-full">
          <Button disabled={locked} onClick={() => {
            const at = playback.get().tick;
            // Outside the clip there is no picture to set, so go to it first.
            if (at < clip.start || at >= clip.start + clip.duration) seek(clip.start);
            actions.toggleKeyframe(clip.id, playback.get().tick);
          }}><Diamond size={14} aria-hidden className={here ? 'fill-gold text-gold' : ''} />{here ? 'Remove keyframe' : 'Add keyframe'}</Button>
        </div>
        <IconButton icon={ChevronRight} label="Next keyframe" onClick={() => jump(1)} disabledReason={clip.keyframes.length === 0 && 'No keyframes yet'} />
      </div>
      {clip.keyframes.length === 0
        ? <p className="text-sm text-dim">To make it move, add a keyframe, move the playhead, then change the position.</p>
        : <Button disabled={locked} onClick={() => actions.clearKeyframes(clip.id, playback.get().tick)}>Stop movement</Button>}
    </Section>
  );
}

const ANIMATIONS: { value: AnimationKind; label: string }[] = [
  { value: 'none', label: 'None' }, { value: 'fade', label: 'Fade' }, { value: 'zoom', label: 'Zoom' }, { value: 'pop', label: 'Pop' },
  { value: 'slide-up', label: 'Slide up' }, { value: 'slide-down', label: 'Slide down' }, { value: 'slide-left', label: 'Slide left' }, { value: 'slide-right', label: 'Slide right' },
];

export function AnimationFold({ clip, locked }: { clip: VisibleClip; locked: boolean }) {
  const { animation } = clip;
  const ends = [['in', 'inTicks', 'Entrance'], ['out', 'outTicks', 'Exit']] as const;
  return (
    <Fold title="Animation">
      {ends.map(([kind, ticks, label]) => (
        <div key={kind}>
          <Row label={label}>
            <Select label={label} value={animation[kind]} options={ANIMATIONS} disabled={locked} onChange={(value) => actions.updateClip(clip.id, { animation: { ...animation, [kind]: value } })} />
          </Row>
          {animation[kind] !== 'none' && (
            <Slider label={`${label} length`} value={toSeconds(animation[ticks])} min={0.1} max={2} step={0.1} decimals={1} unit=" s" disabled={locked} onCommit={(seconds) => actions.updateClip(clip.id, { animation: { ...animation, [ticks]: Math.round(seconds * TICKS_PER_SECOND) } }, `${clip.id}.${ticks}`)} />
          )}
        </div>
      ))}
    </Fold>
  );
}

export function TimingSection({ clip, locked }: { clip: Clip; locked: boolean }) {
  return (
    <Section title="Timing">
      <Row label="Start (seconds)"><NumberField label="Start in seconds" value={toSeconds(clip.start)} min={0} max={DAY} step={0.1} decimals={2} disabled={locked} onCommit={(value) => actions.setTiming(clip.id, { start: value * TICKS_PER_SECOND })} /></Row>
      <Row label="Length (seconds)"><NumberField label="Length in seconds" value={toSeconds(clip.duration)} min={0} max={DAY} step={0.1} decimals={2} disabled={locked} onCommit={(value) => actions.setTiming(clip.id, { duration: value * TICKS_PER_SECOND })} /></Row>
      <p className="text-sm text-dim">Clips on the same track cannot overlap{clip.kind === 'video' || clip.kind === 'audio' ? ', and cannot run longer than their file' : ''}.</p>
    </Section>
  );
}
