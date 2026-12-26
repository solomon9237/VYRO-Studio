import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { IconButton } from './controls.tsx';

/** Native dialog: the browser handles focus trapping, Escape and the backdrop. */
interface DialogProps {
  title: string;
  onClose: () => void;
  /** Stays open until the work inside is finished or cancelled. */
  busy?: boolean;
  children: ReactNode;
}

export function Dialog({ title, onClose, busy = false, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onCancel={(event) => busy && event.preventDefault()}
      onClick={(event) => !busy && event.target === event.currentTarget && event.currentTarget.close()}
      className="w-[min(460px,calc(100vw-24px))] rounded-lg border border-line bg-panel p-0"
    >
      <header className="flex items-center justify-between border-b border-line py-2 pr-2 pl-4">
        <h2 className="font-medium">{title}</h2>
        {!busy && <IconButton icon={X} label="Close" onClick={() => ref.current?.close()} />}
      </header>
      <div className="max-h-[75dvh] overflow-y-auto scrollbar-thin">{children}</div>
    </dialog>
  );
}
