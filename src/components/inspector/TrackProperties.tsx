import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { shiftTrack } from '../../core/operations.ts';
import { useStore } from '../../store/createStore.ts';
import { actions, editor, selectProject } from '../../store/editor.ts';
import type { Track } from '../../types/project.ts';
import { Button, Row, Section, Toggle } from '../ui/controls.tsx';

export function TrackProperties({ track }: { track: Track }) {
  const [name, setName] = useState(track.name);
  const project = useStore(editor, selectProject);
  const canShift = (by: -1 | 1) => shiftTrack(project, track.id, by) !== project;
  const clipCount = project.clips.filter((clip) => clip.trackId === track.id).length;
  return (
    <Section title="Track">
      <Row label="Name">
        <input aria-label="Track name" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} onBlur={() => (name.trim() ? actions.updateTrack(track.id, { name: name.trim() }) : setName(track.name))} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} className="h-8 w-36 rounded-md bg-raised px-2 pointer-coarse:h-10" />
      </Row>
      {track.kind !== 'audio' && <Toggle label="Hidden" checked={track.hidden} onChange={(hidden) => actions.updateTrack(track.id, { hidden })} />}
      {track.kind !== 'text' && <Toggle label="Muted" checked={track.muted} onChange={(muted) => actions.updateTrack(track.id, { muted })} />}
      <Toggle label="Locked" checked={track.locked} onChange={(locked) => actions.updateTrack(track.id, { locked })} />
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={!canShift(-1)} onClick={() => actions.shiftTrack(track.id, -1)}><ArrowUp size={16} aria-hidden />Move up</Button>
        <Button disabled={!canShift(1)} onClick={() => actions.shiftTrack(track.id, 1)}><ArrowDown size={16} aria-hidden />Move down</Button>
      </div>
      {track.kind !== 'audio' && <p className="text-sm text-dim">Higher tracks appear in front of lower ones.</p>}
      <Button danger disabled={track.locked} onClick={() => actions.removeTrack(track.id)}>
        <Trash2 size={16} aria-hidden />
        {clipCount ? `Delete track and ${clipCount} ${clipCount === 1 ? 'clip' : 'clips'}` : 'Delete track'}
      </Button>
    </Section>
  );
}
