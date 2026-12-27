import { AudioLines, Merge, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { continuation, findAsset, isClipLocked } from '../../core/operations.ts';
import { backgroundColor, suggestColor } from '../../core/pictureAdvice.ts';
import { cropToAspect, croppedSize, isTimed, MAX_SPEED, MIN_SPEED, NEUTRAL_COLOR, NO_CROP } from '../../core/source.ts';
import type { TimedClip } from '../../core/source.ts';
import { toSeconds, TICKS_PER_SECOND } from '../../core/time.ts';
import { coverScale } from '../../engine/compositor.ts';
import { pixelsOf } from '../../engine/pixels.ts';
import { playback } from '../../engine/playback.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import { library } from '../../store/library.ts';
import { ui } from '../../store/ui.ts';
import type { ColorAdjust, Crop, Cutout, ImageClip, MediaAsset, MediaClip, VideoClip } from '../../types/project.ts';
import { LooksWarning } from '../panels/LooksWarning.tsx';
import { Button, ColorField, Fold, NumberField, Row, Section, Segmented, Slider, Toggle } from '../ui/controls.tsx';
import { transformAt } from '../../core/visual.ts';
import { AnimationFold, LockedNote, PositionSection, TimingSection } from './ClipSections.tsx';

const SPEEDS = [0.5, 1, 1.5, 2];

function SoundFold({ clip, locked }: { clip: TimedClip; locked: boolean }) {
  const peaks = useStore(library, (state) => state.peaks[clip.mediaId]);
  const longest = toSeconds(clip.duration);
  const fade = (key: 'fadeIn' | 'fadeOut') => (seconds: number) =>
    actions.updateClip(clip.id, { [key]: Math.round(seconds * TICKS_PER_SECOND) }, `${clip.id}.${key}`);

  if (clip.kind === 'video' && clip.reversed) {
    return <Fold title="Sound"><p className="text-sm text-dim">Reversed video plays without sound.</p></Fold>;
  }
  if (peaks && clip.kind === 'video' && peaks.every((peak) => peak === 0)) {
    return <Fold title="Sound"><p className="text-sm text-dim">This video has no sound.</p></Fold>;
  }
  return (
    <Fold title="Sound">
      <Slider label="Volume" value={clip.volume * 100} min={0} max={200} unit="%" disabled={locked} onCommit={(value) => actions.updateClip(clip.id, { volume: value / 100 }, `${clip.id}.volume`)} />
      <Slider label="Fade in" value={Math.min(longest, toSeconds(clip.fadeIn))} min={0} max={Math.min(10, longest)} step={0.1} decimals={1} unit=" s" disabled={locked} onCommit={fade('fadeIn')} />
      <Slider label="Fade out" value={Math.min(longest, toSeconds(clip.fadeOut))} min={0} max={Math.min(10, longest)} step={0.1} decimals={1} unit=" s" disabled={locked} onCommit={fade('fadeOut')} />
      {clip.kind === 'video' && (
        <Button disabled={locked || clip.volume === 0} onClick={() => actions.separateSound(clip.id)}><AudioLines size={16} aria-hidden />Separate sound</Button>
      )}
    </Fold>
  );
}

function SpeedFold({ clip, locked }: { clip: TimedClip; locked: boolean }) {
  return (
    <Fold title="Speed">
      <Segmented label="Speed" value={clip.speed} disabled={locked} onChange={(speed) => actions.setSpeed(clip.id, speed)} options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
      <Row label="Custom speed"><NumberField label="Custom speed" value={clip.speed} min={MIN_SPEED} max={MAX_SPEED} step={0.05} decimals={2} unit="×" disabled={locked} onCommit={(speed) => actions.setSpeed(clip.id, speed)} /></Row>
      {clip.kind === 'video' && (
        <>
          <Toggle label="Reverse" checked={clip.reversed} disabled={locked} onChange={(reversed) => actions.updateClip(clip.id, { reversed })} />
          {clip.reversed && <p className="text-sm text-dim">Reversed video can stutter in the preview, most of all on phones. It has no sound.</p>}
        </>
      )}
    </Fold>
  );
}

const COLORS: [keyof ColorAdjust, string][] = [['brightness', 'Brightness'], ['contrast', 'Contrast'], ['saturation', 'Saturation']];

function ColorFold({ clip, locked }: { clip: VideoClip | ImageClip; locked: boolean }) {
  const url = useStore(library, (state) => state.files[clip.mediaId]?.thumbnailUrl);
  return (
    <Fold title="Colour">
      <LooksWarning />
      {COLORS.map(([key, label]) => (
        <Slider key={key} label={label} value={clip.color[key]} min={-100} max={100} disabled={locked} onCommit={(value) => actions.updateClip(clip.id, { color: { ...clip.color, [key]: value } }, `${clip.id}.${key}`)} />
      ))}
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={locked || !url} onClick={() => url && void pixelsOf(url).then((pixels) => actions.updateClip(clip.id, { color: suggestColor(pixels) }), () => undefined)}>Auto</Button>
        <Button disabled={locked} onClick={() => actions.updateClip(clip.id, { color: NEUTRAL_COLOR })}>Reset</Button>
      </div>
    </Fold>
  );
}

/** How much of the edge must share a colour before it is called plain. */
const PLAIN_SHARE = 0.35;

function CutoutFold({ clip, locked }: { clip: VideoClip | ImageClip; locked: boolean }) {
  const url = useStore(library, (state) => state.files[clip.mediaId]?.thumbnailUrl);
  const [busyBackground, setBusyBackground] = useState(false);
  const { cutout } = clip;
  const set = (next: Cutout | null, gesture?: string) => actions.updateClip(clip.id, { cutout: next }, gesture);
  const find = () => url && void pixelsOf(url).then((pixels) => {
    const { color, share } = backgroundColor(pixels);
    setBusyBackground(share < PLAIN_SHARE);
    set({ color, amount: 40 });
  }, () => undefined);
  return (
    <Fold title="Remove background">
      <LooksWarning />
      {!cutout ? (
        <>
          <p className="text-sm text-dim">Works with a green screen or a plain, evenly lit wall. It removes one colour, so a busy background will not come away.</p>
          <Button primary disabled={locked || !url} onClick={find}>Remove background</Button>
        </>
      ) : (
        <>
          {busyBackground && <p role="status" className="text-sm text-gold">This background is not one plain colour, so the result will be rough.</p>}
          <ColorField label="Colour to remove" value={cutout.color} disabled={locked} onChange={(color) => set({ ...cutout, color }, `${clip.id}.cutout`)} />
          <Slider label="Amount" value={cutout.amount} min={1} max={100} unit="%" disabled={locked} onCommit={(amount) => set({ ...cutout, amount }, `${clip.id}.cutout`)} />
          <Button disabled={locked} onClick={() => set(null)}>Bring background back</Button>
        </>
      )}
    </Fold>
  );
}

const SIDES: [side: keyof Crop, opposite: keyof Crop, label: string][] = [
  ['left', 'right', 'Left'], ['right', 'left', 'Right'], ['top', 'bottom', 'Top'], ['bottom', 'top', 'Bottom'],
];
const SHAPES: [label: string, aspect: number][] = [['9:16', 9 / 16], ['16:9', 16 / 9], ['1:1', 1], ['4:5', 4 / 5]];
/** At least a twentieth of the picture always remains. */
const MAX_CROP = 0.95;

function CropFold({ clip, asset, locked }: { clip: VideoClip | ImageClip; asset: MediaAsset; locked: boolean }) {
  const set = (crop: Crop, gesture?: string) => actions.updateClip(clip.id, { crop }, gesture);
  return (
    <Fold title="Crop">
      <div className="grid grid-cols-4 gap-1.5">
        {SHAPES.map(([label, aspect]) => (
          <button key={label} type="button" disabled={locked} onClick={() => set(cropToAspect(asset, aspect))} className="min-h-8 rounded-md bg-raised text-sm hover:bg-hover disabled:opacity-50 pointer-coarse:min-h-10">{label}</button>
        ))}
      </div>
      {SIDES.map(([side, opposite, label]) => (
        <Slider key={side} label={label} value={clip.crop[side] * 100} min={0} max={95} unit="%" disabled={locked} onCommit={(value) => set({ ...clip.crop, [side]: Math.min(value / 100, MAX_CROP - clip.crop[opposite]) }, `${clip.id}.crop.${side}`)} />
      ))}
      <Button disabled={locked} onClick={() => set(NO_CROP)}>Remove crop</Button>
    </Fold>
  );
}

export function MediaProperties({ clip }: { clip: MediaClip }) {
  const project = useStore(editor, selectProject);
  const missing = useStore(library, (state) => !state.files[clip.mediaId]);
  const asset = findAsset(project, clip.mediaId);
  const locked = isClipLocked(project, clip);
  if (!asset) return null;
  const centre = (scale: number) => actions.updateTransform(clip.id, { x: 0, y: 0, rotation: 0, scale }, playback.get().tick);

  return (
    <>
      {locked && <LockedNote />}
      <Section title="File">
        <p className="text-sm break-words text-dim">{asset.name}</p>
        {missing && <p className="text-sm text-danger">This file is not on this device any more. Open its details to choose it again.</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => ui.set({ dialog: 'media', mediaId: asset.id })}>File details</Button>
          {continuation(project, clip.id) && <Button disabled={locked} onClick={() => actions.joinNext(clip.id)}><Merge size={16} aria-hidden />Join with next part</Button>}
        </div>
      </Section>
      {clip.kind !== 'audio' && (
        <Section title="Size in frame">
          <div className="grid grid-cols-3 gap-2">
            <Button disabled={locked} onClick={() => centre(1)}>Fit</Button>
            <Button disabled={locked} onClick={() => centre(coverScale(croppedSize(asset, clip.crop), project.canvas.width, project.canvas.height))}>Fill</Button>
            <Button disabled={locked} onClick={() => {
              const { tick } = playback.get();
              actions.updateTransform(clip.id, { rotation: ((transformAt(clip, tick).rotation + 270) % 360) - 180 }, tick);
            }}><RotateCw size={16} aria-label="Rotate a quarter turn" />90°</Button>
          </div>
          <p className="text-sm text-dim">Fit shows the whole picture. Fill covers the frame and cuts the edges.</p>
        </Section>
      )}
      {isTimed(clip) && <SoundFold clip={clip} locked={locked} />}
      {isTimed(clip) && <SpeedFold clip={clip} locked={locked} />}
      {clip.kind !== 'audio' && (
        <>
          <ColorFold clip={clip} locked={locked} />
          <CutoutFold clip={clip} locked={locked} />
          <CropFold clip={clip} asset={asset} locked={locked} />
          <AnimationFold clip={clip} locked={locked} />
          <PositionSection clip={clip} locked={locked} />
        </>
      )}
      <TimingSection clip={clip} locked={locked} />
    </>
  );
}
