import type { ReactNode } from 'react';

interface ImportButtonProps {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  children: ReactNode;
}

export const ACCEPT_ALL = 'video/*,image/*,audio/*,.mov,.mkv';
export const ACCEPT_AUDIO = 'audio/*,.mp3,.m4a,.wav,.ogg';

/** A real file input under a styled label, so it works with keyboards and phone pickers. */
export function ImportButton({ accept, multiple, onFiles, children }: ImportButtonProps) {
  return (
    <label className="relative flex min-h-11 items-center justify-center gap-2 rounded-md bg-gold px-3 text-center text-sm font-medium text-stage transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gold hover:bg-glow">
      {children}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // Cleared so the same file can be chosen twice in a row.
          event.target.value = '';
          onFiles(files);
        }}
        className="absolute inset-0 w-full cursor-pointer opacity-0"
      />
    </label>
  );
}
