import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { IconButton } from './controls.tsx';

/** Native dialog: the browser handles focus trapping, Escape and the backdrop. */
interface DialogProps {
  title: string;
  onClose: () => void;
  /** Stays open until the work inside is finished or cancelled. */
  busy?: boolean;
  /** Fills a phone's screen, with a way back at the top left. */
  page?: boolean;
  /** Goes back one page. Without it, back closes. */
  onBack?: () => void;
  children: ReactNode;
}

export function Dialog({ title, onClose, busy = false, page = false, onBack, children }: DialogProps) {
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
      className={`border-line bg-panel p-0 ${page ? 'h-dvh max-h-none w-screen max-w-none sm:h-[min(760px,90dvh)] sm:w-[480px] sm:rounded-xl sm:border' : 'w-[min(460px,calc(100vw-24px))] rounded-lg border'}`}
    >
      {page ? (
        <div className="flex h-full flex-col">
          <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-2 py-2">
            <IconButton icon={ChevronLeft} label={onBack ? 'Back' : 'Close'} onClick={() => (onBack ? onBack() : ref.current?.close())} />
            <h2 className="text-lg font-medium">{title}</h2>
          </header>
          <div key={title} className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)] scrollbar-thin">{children}</div>
        </div>
      ) : (
        <>
          <header className="flex items-center justify-between border-b border-line py-2 pr-2 pl-4">
            <h2 className="font-medium">{title}</h2>
            {!busy && <IconButton icon={X} label="Close" onClick={() => ref.current?.close()} />}
          </header>
          <div className="max-h-[75dvh] overflow-y-auto scrollbar-thin">{children}</div>
        </>
      )}
    </dialog>
  );
}
