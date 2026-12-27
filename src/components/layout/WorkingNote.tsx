import { useStore } from '../../store/createStore.ts';
import { library } from '../../store/library.ts';
import { ui } from '../../store/ui.ts';

/** Says what the app is busy with, over the picture. */
export function WorkingNote() {
  const importing = useStore(library, (state) => state.importing[0]);
  const working = useStore(ui, (state) => state.working);
  const text = working ?? (importing === undefined ? null : `Opening ${importing}…`);
  return text && <p role="status" className="fixed top-16 left-1/2 z-30 max-w-[80vw] -translate-x-1/2 truncate rounded-full bg-raised px-4 py-2 text-sm shadow-[0_2px_12px_rgb(0_0_0/0.5)]">{text}</p>;
}
