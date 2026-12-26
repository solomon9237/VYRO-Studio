import type { Project } from '../types/project.ts';
import { parseProject } from './project.ts';

/**
 * A backup is one file: a short label, a description in JSON, then the project's
 * files one after another. Nothing is compressed, because video already is, so even
 * a large backup is ready at once.
 */
const LABEL = 'VYROPROJ';
const VERSION = 1;
const PREFIX_BYTES = 16;
const MAX_DESCRIPTION = 100_000_000;

export interface BackupFile {
  id: string;
  file: Blob;
  thumbnail: Blob | null;
}

interface Entry {
  id: string;
  type: string;
  size: number;
  /** Zero when there is no thumbnail. */
  thumbnail: number;
}

export function writeBackup(project: Project, files: BackupFile[]): Blob {
  const entries: Entry[] = files.map(({ id, file, thumbnail }) => ({ id, type: file.type, size: file.size, thumbnail: thumbnail?.size ?? 0 }));
  const description = new TextEncoder().encode(JSON.stringify({ project, files: entries }));
  const prefix = new Uint8Array(PREFIX_BYTES);
  prefix.set(new TextEncoder().encode(LABEL));
  new DataView(prefix.buffer).setUint32(8, VERSION);
  new DataView(prefix.buffer).setUint32(12, description.length);
  return new Blob([prefix, description, ...files.flatMap(({ file, thumbnail }) => (thumbnail ? [file, thumbnail] : [file]))], { type: 'application/octet-stream' });
}

const isSize = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function isEntry(value: unknown): value is Entry {
  if (typeof value !== 'object' || value === null) return false;
  const { id, type, size, thumbnail } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof type === 'string' && isSize(size) && isSize(thumbnail);
}

const DAMAGED = 'This backup is damaged or incomplete. Try copying it to this device again.';

export async function readBackup(backup: Blob): Promise<{ project: Project; files: BackupFile[] }> {
  const prefix = new Uint8Array(await backup.slice(0, PREFIX_BYTES).arrayBuffer());
  if (prefix.length < PREFIX_BYTES || new TextDecoder().decode(prefix.subarray(0, 8)) !== LABEL) {
    throw new Error('This is not a VYRO Studio backup. Choose a file whose name ends in .vyro.');
  }
  const view = new DataView(prefix.buffer);
  if (view.getUint32(8) > VERSION) throw new Error('This backup was made by a newer version of VYRO Studio. Reload the app to update it, then try again.');
  const length = view.getUint32(12);
  if (length > MAX_DESCRIPTION || PREFIX_BYTES + length > backup.size) throw new Error(DAMAGED);

  let content: unknown;
  try {
    content = JSON.parse(await backup.slice(PREFIX_BYTES, PREFIX_BYTES + length).text());
  } catch {
    throw new Error(DAMAGED);
  }
  const { project: saved, files: entries } = (content ?? {}) as { project?: unknown; files?: unknown };
  const project = parseProject(saved);
  if (!project || !Array.isArray(entries) || !entries.every(isEntry)) throw new Error(DAMAGED);

  let at = PREFIX_BYTES + length;
  const take = (size: number, type: string): Blob => {
    const part = backup.slice(at, at + size, type);
    at += size;
    return part;
  };
  const files = entries.map(({ id, type, size, thumbnail }) => ({ id, file: take(size, type), thumbnail: thumbnail ? take(thumbnail, 'image/jpeg') : null }));
  // A copy that stopped part way would otherwise only fail later, while editing.
  if (at !== backup.size) throw new Error(DAMAGED);
  return { project, files };
}
