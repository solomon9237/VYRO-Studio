import { Download, Share2 } from 'lucide-react';
import { getProject } from '../../store/editor.ts';
import { Button } from '../ui/controls.tsx';
import { fileName } from './fileName.ts';

/** Download everywhere, and share where the device allows it. On iPhones, sharing is how a video reaches Photos. */
export function SaveFile({ blob, url, extension, label }: { blob: Blob; url: string; extension: string; label: string }) {
  const name = fileName(getProject().name, extension);
  const file = new File([blob], name, { type: blob.type });
  const canShare = matchMedia('(pointer: coarse)').matches && (navigator.canShare?.({ files: [file] }) ?? false);
  return (
    <div className="space-y-2">
      <a href={url} download={name} className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-gold font-medium text-stage hover:bg-glow">
        <Download size={16} aria-hidden />
        {label}
      </a>
      {canShare && (
        <div className="*:w-full">
          <Button onClick={() => void navigator.share({ files: [file] }).catch(() => undefined)}><Share2 size={16} aria-hidden />Share or save to photos</Button>
        </div>
      )}
    </div>
  );
}
