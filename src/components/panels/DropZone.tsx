import { useEffect, useState } from 'react';
import { importFiles } from '../../store/library.ts';
import { ui } from '../../store/ui.ts';

/** Files can be dropped anywhere. Without this, the browser would leave the editor to open them. */
export function DropZone() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const onLeave = (event: DragEvent) => event.relatedTarget === null && setOver(false);
    const onDrop = (event: DragEvent) => {
      setOver(false);
      if (!hasFiles(event)) return;
      event.preventDefault();
      ui.set({ panel: 'media' });
      void importFiles(event.dataTransfer?.files ?? []);
    };
    document.addEventListener('dragover', onOver);
    document.addEventListener('dragleave', onLeave);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragover', onOver);
      document.removeEventListener('dragleave', onLeave);
      document.removeEventListener('drop', onDrop);
    };
  }, []);
  if (!over) return null;
  return <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center border-2 border-gold bg-black/70 text-lg font-medium">Drop to import</div>;
}
