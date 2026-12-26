import { pause, playback } from '../../engine/playback.ts';
import { EMOJI, SHAPES } from '../../engine/stickers.ts';
import { actions } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';

const TILE = 'grid aspect-square place-items-center rounded-md bg-raised transition-colors hover:bg-hover';

export function StickersPanel() {
  const add = (symbol: string) => {
    pause();
    actions.addSticker(playback.get().tick, symbol);
    ui.set({ sheet: null });
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-1.5 max-lg:grid-cols-6">
        {Object.entries(SHAPES).map(([id, { label, path }]) => (
          <button key={id} type="button" aria-label={label} data-tip={label} onClick={() => add(id)} className={TILE}>
            <svg viewBox="0 0 100 100" aria-hidden className="size-3/5 fill-gold"><path fillRule="evenodd" d={path} /></svg>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-1.5 max-lg:grid-cols-6">
        {EMOJI.map((emoji) => <button key={emoji} type="button" onClick={() => add(emoji)} className={`${TILE} text-2xl`}>{emoji}</button>)}
      </div>
      <p className="text-sm text-dim">Stickers are added at the playhead. Emoji look the way your device draws them.</p>
    </div>
  );
}
