import { FolderInput } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { listProjects } from '../../storage/projectDb.ts';
import type { SavedProject } from '../../storage/projectDb.ts';
import { lockedProjects } from '../../storage/projectLock.ts';
import { backUpProject, duplicateProject, openProject, removeProject, renameProject, restoreBackup } from '../../storage/session.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, selectProject } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import { download } from '../dialogs/download.ts';
import { fileName } from '../dialogs/fileName.ts';
import { ImportButton } from '../panels/ImportButton.tsx';
import { ProjectCard } from './ProjectCard.tsx';

const amount = (bytes: number): string => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** Every saved project, with backups. */
export function ProjectsList() {
  const hasProject = useStore(ui, (state) => state.hasProject);
  const openId = useStore(editor, (state) => selectProject(state).id);
  const [saved, setSaved] = useState<SavedProject[] | null>(null);
  const [locked, setLocked] = useState(new Set<string>());
  const [storage, setStorage] = useState('');
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const [projects, held, space] = await Promise.all([
      listProjects(), lockedProjects(), navigator.storage?.estimate?.().catch(() => null),
    ]);
    setSaved(projects);
    setLocked(held);
    if (space?.usage && space.quota) setStorage(`Using about ${amount(space.usage)}. This browser allows up to ${amount(space.quota)}.`);
  }, []);

  const reportUnreadable = () => setMessage({ text: 'Saved projects could not be read. Your browser may be blocking storage.', bad: true });

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage({ text, bad: false });
    } catch (error) {
      setMessage({ text: error instanceof Error && error.message ? error.message : 'That did not work. Please try again.', bad: true });
    }
    await refresh().catch(reportUnreadable);
    setBusy(false);
  };

  useEffect(() => {
    // Not marked as busy, so a backup chosen while the list loads is not ignored.
    void refresh().catch(reportUnreadable);
    // Another tab may have changed or closed something.
    const onFocus = () => void refresh().catch(() => undefined);
    addEventListener('focus', onFocus);
    return () => removeEventListener('focus', onFocus);
  }, [refresh]);

  const backUp = (id: string) => run(async () => {
    const { backup, name, missing } = await backUpProject(id);
    download(backup, fileName(name, 'vyro'));
    const size = `Backup made (${amount(backup.size)}). Keep it somewhere safe, such as Google Drive.`;
    return missing ? `${size} ${missing} ${missing === 1 ? 'file was' : 'files were'} missing from this device and could not be included.` : size;
  });

  const restore = (file: File | undefined) => {
    if (!file || busy) return;
    void run(async () => {
      await restoreBackup(file);
      return 'Project restored. It is first in the list.';
    });
  };

  return (
    // A dropped file would otherwise replace the page.
    <div className="min-h-full" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); restore(event.dataTransfer.files[0]); }}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-medium">Projects</h1>
        <ImportButton quiet accept="" onFiles={([file]) => restore(file)}>
          <FolderInput size={16} aria-hidden />
          Restore a backup
        </ImportButton>
      </div>
      {message && <p role={message.bad ? 'alert' : 'status'} className={`mb-3 rounded-md bg-raised px-3 py-2.5 text-sm ${message.bad ? 'text-danger' : ''}`}>{message.text}</p>}
      {saved?.length === 0 && <p className="text-dim">Nothing here yet. Start a video from the Create screen.</p>}
      <ul className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2 lg:grid-cols-3">
        {saved?.map((entry) => (
          <ProjectCard
            key={entry.id}
            saved={entry}
            busy={busy}
            elsewhere={locked.has(entry.id) && !(hasProject && entry.id === openId)}
            actions={{
              open: () => void run(() => openProject(entry.id)),
              rename: (name) => void run(() => renameProject(entry.id, name)),
              duplicate: () => void run(() => duplicateProject(entry.id)),
              backUp: () => void backUp(entry.id),
              remove: () => void run(() => removeProject(entry.id)),
            }}
          />
        ))}
      </ul>
      <p className="mt-6 text-sm leading-relaxed text-dim">
        Projects are stored only in this browser. Clearing its data deletes them, so back up work you want to keep. A backup also moves a project to another device. {storage}
      </p>
    </div>
  );
}
