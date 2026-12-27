import type { CSSProperties, ReactNode } from 'react';

interface ImportButtonProps {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  /** For a secondary choice beside a main button. */
  quiet?: boolean;
  children: ReactNode;
}

export const ACCEPT_ALL = 'video/*,image/*,audio/*,.mov,.mkv';
export const ACCEPT_AUDIO = 'audio/*,.mp3,.m4a,.wav,.ogg';

interface FilePickerProps {
  accept: string;
  multiple?: boolean;
  /** Phones open the camera instead of the library. */
  capture?: 'environment';
  label?: string;
  onFiles: (files: File[]) => void;
  /** Must position the label, because the input fills it. */
  className: string;
  style?: CSSProperties;
  children: ReactNode;
}

/** A real file input under a styled label, so it works with keyboards and phone pickers. */
export function FilePicker({ accept, multiple, capture, label, onFiles, className, style, children }: FilePickerProps) {
  return (
    <label className={`focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gold ${className}`} style={style}>
      {children}
      <input
        type="file"
        aria-label={label}
        accept={accept}
        multiple={multiple}
        capture={capture}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (files.length > 0) onFiles(files);
        }}
        // Cleared so the same file can be chosen twice in a row. Not after choosing, because
        // the phone may then take the files back before they are read.
        onClick={(event) => { event.currentTarget.value = ''; }}
        className="absolute inset-0 w-full cursor-pointer opacity-0"
      />
    </label>
  );
}

export function ImportButton({ quiet, ...picker }: ImportButtonProps) {
  return <FilePicker {...picker} className={`relative flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-center text-sm font-medium transition-colors ${quiet ? 'bg-raised hover:bg-hover' : 'bg-gold text-stage hover:bg-glow'}`} />;
}
