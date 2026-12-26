import type { DragEvent } from 'react';

/**
 * The library file being dragged. Browsers hide drag contents until the drop,
 * but the timeline needs to know the file's length to show where it will land.
 */
let assetId: string | null = null;

export const dragMedia = {
  current: (): string | null => assetId,
  start: (event: DragEvent, id: string) => {
    assetId = id;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('text/plain', '');
  },
  end: () => {
    assetId = null;
  },
};
