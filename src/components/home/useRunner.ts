import { ui } from '../../store/ui.ts';

/** Runs one start at a time and says why if it fails. */
export function useRunner(): (work: () => Promise<void>) => void {
  return (work) => {
    if (ui.get().starting) return;
    ui.set({ starting: true, problem: '' });
    work()
      .catch((error: unknown) => ui.set({ problem: error instanceof Error && error.message ? error.message : 'That did not work. Please try again.' }))
      .finally(() => ui.set({ starting: false }));
  };
}
