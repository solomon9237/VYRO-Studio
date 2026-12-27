import { Film } from 'lucide-react';
import { useEffect, useState } from 'react';

/** The picture saved with a project. Its parent must be positioned. */
export function Cover({ blob, fill = false }: { blob: Blob | null; fill?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url ? <img src={url} alt="" className={`absolute inset-0 size-full ${fill ? 'object-cover' : 'object-contain'}`} /> : <Film size={28} aria-hidden className="text-dim" />;
}
