import { ArrowLeft, FolderInput } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ASPECTS } from '../../core/project.ts';
import { listProjects } from '../../storage/projectDb.ts';
import type { SavedProject } from '../../storage/projectDb.ts';
import { lockedProjects } from '../../storage/projectLock.ts';
import { backUpProject, duplicateProject, openProject, removeProject, renameProject, restoreBackup, startProject } from '../../storage/session.ts';
import { useStore } from '../../store/createStore.ts';
import { editor, selectProject } from '../../store/editor.ts';
import { ui } from '../../store/ui.ts';
import { download } from '../dialogs/download.ts';
import { fileName } from '../dialogs/fileName.ts';
import { ImportButton } from '../panels/ImportButton.tsx';
import { Button } from '../ui/controls.tsx';
import { Logo } from '../ui/Logo.tsx';
import { ProjectCard } from './ProjectCard.tsx';

const amount = (bytes: number): string => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

export function ProjectsScreen() {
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

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage({ text, bad: false });
    } catch (error) {
      setMessage({ text: error instanceof Error && error.message ? error.message : 'That did not work. Please try again.', bad: true });
    }
    await refresh().catch(() => setMessage({ text: 'Saved projects could not be read. Your browser may be blocking storage.', bad: true }));
    setBusy(false);
  };

  useEffect(() => {
    void run(async () => undefined);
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
    <div className="flex min-h-0 flex-1 flex-col" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); restore(event.dataTransfer.files[0]); }}>
      <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line px-3">
        <Logo size={26} />
        <h1 className="flex-1 font-medium">VYRO Studio</h1>
        {hasProject && <Button onClick={() => ui.set({ view: 'editor' })}><ArrowLeft size={16} aria-hidden />Back to editing</Button>}
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto max-w-5xl space-y-8 px-4 py-6">
          <section>
            <h2 className="mb-3 text-lg font-medium">New project</h2>
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {ASPECTS.map(({ id, label, use, width, height }) => (
                <button key={id} type="button" disabled={busy} onClick={() => void run(() => startProject({ aspect: id, width, height }))} className="flex flex-col items-center gap-2 rounded-lg bg-raised px-1 py-4 text-center transition-colors hover:bg-hover disabled:opacity-50">
                  <span aria-hidden className="grid h-10 place-items-center">
                    <span className="block rounded-[3px] border-2 border-gold" style={{ width: (width / Math.max(width, height)) * 38, height: (height / Math.max(width, height)) * 38 }} />
                  </span>
                  <span className="font-medium">{label}</span>
                  <span className="text-xs text-dim max-sm:hidden">{use}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-medium">Your projects</h2>
              <ImportButton quiet accept="" onFiles={([file]) => restore(file)}>
                <FolderInput size={16} aria-hidden />
                Restore a backup
              </ImportButton>
            </div>
            {message && <p role={message.bad ? 'alert' : 'status'} className={`mb-3 rounded-md bg-raised px-3 py-2.5 text-sm ${message.bad ? 'text-danger' : ''}`}>{message.text}</p>}
            {saved?.length === 0 && <p className="text-dim">Nothing here yet. Choose a format above to start.</p>}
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
          </section>

          <p className="text-sm leading-relaxed text-dim">
            Projects are stored only in this browser. Clearing its data deletes them, so back up work you want to keep. A backup also moves a project to another device. {storage}
          </p>
        </div>
      </main>
    </div>
  );
}
