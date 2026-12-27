import { Component } from 'react';
import type { ReactNode } from 'react';
import { backUpProject } from '../storage/session.ts';
import { getProject } from '../store/editor.ts';
import { download } from './dialogs/download.ts';
import { fileName } from './dialogs/fileName.ts';
import { Button } from './ui/controls.tsx';

interface State {
  error: Error | null;
  message: string;
}

/** Shown if the interface breaks. Without it, React would leave an empty page. */
export class ErrorScreen extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null, message: '' };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  private readonly backUp = async (): Promise<void> => {
    try {
      const { backup, name } = await backUpProject(getProject().id);
      download(backup, fileName(name, 'vyro'));
      this.setState({ message: 'Backup made. You can restore it from the All projects screen.' });
    } catch {
      this.setState({ message: 'The backup could not be made. Your last saved version is still on this device.' });
    }
  };

  override render(): ReactNode {
    const { error, message } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="mx-auto max-w-md space-y-4 px-6 pt-[18vh]">
        <h1 className="text-xl font-medium">Something went wrong</h1>
        <p className="leading-relaxed text-dim">Your project is saved on this device. Reload to carry on. If this keeps happening, back up the project and send the message below to the developer.</p>
        <div className="flex flex-wrap gap-2">
          <Button primary onClick={() => location.reload()}>Reload</Button>
          <Button onClick={() => void this.backUp()}>Back up this project</Button>
        </div>
        {message && <p role="status" className="text-sm">{message}</p>}
        <pre className="overflow-x-auto rounded-md bg-raised p-3 text-xs whitespace-pre-wrap text-dim">{error.message}</pre>
      </main>
    );
  }
}
