import { readMp4 } from './mp4Reader.ts';
import type { Mp4Track } from './mp4Reader.ts';
import { openSound } from './sound.ts';

export type OpenFiles = Record<string, { url: string } | undefined>;

/** Opens each of a project's files once, however many clips use it. */
export class MediaFiles {
  private readonly opened = new Map<string, Promise<{ file: Blob; tracks: Mp4Track[]; url: string }>>();
  private readonly sounds = new Map<string, ReturnType<typeof openSound>>();
  private readonly files: OpenFiles;

  constructor(files: OpenFiles) {
    this.files = files;
  }

  open(id: string) {
    let found = this.opened.get(id);
    if (!found) {
      const url = this.files[id]?.url;
      if (!url) return Promise.reject(new Error('A file used in this video is missing. Choose it again in the media library.'));
      found = fetch(url).then((response) => response.blob()).then(async (file) => ({ file, url, tracks: await readMp4(file).catch(() => []) }));
      this.opened.set(id, found);
    }
    return found;
  }

  sound(id: string) {
    let found = this.sounds.get(id);
    if (!found) {
      found = this.open(id).then(({ file, tracks }) => openSound(file, tracks));
      this.sounds.set(id, found);
    }
    return found;
  }
}
