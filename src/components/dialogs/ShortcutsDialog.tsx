import { SHORTCUTS } from '../../hooks/useShortcuts.ts';
import { Dialog } from '../ui/Dialog.tsx';

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <dl className="px-4 py-2 text-sm">
        {SHORTCUTS.map(([keys, action]) => (
          <div key={keys} className="flex justify-between gap-4 py-2">
            <dt className="text-dim">{action}</dt>
            <dd className="font-medium whitespace-nowrap">{keys}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
