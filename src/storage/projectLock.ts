/**
 * Two tabs editing one project would keep saving over each other, so each project
 * can be open in one tab at a time. The browser frees the lock when a tab closes,
 * even after a crash.
 */
let release: (() => void) | null = null;

const nameFor = (id: string): string => `vyro-project-${id}`;
/** Long enough for a page that is being reloaded to let go of its own lock. */
const WAIT_MS = 600;

export function unlockProject(): void {
  release?.();
  release = null;
}

/** False when another tab has the project open. */
export async function lockProject(id: string): Promise<boolean> {
  if (!navigator.locks) return true;
  return new Promise((resolve) => {
    navigator.locks
      .request(nameFor(id), { signal: AbortSignal.timeout(WAIT_MS) }, () => {
        unlockProject();
        resolve(true);
        return new Promise<void>((done) => { release = done; });
      })
      .catch(() => resolve(false));
  });
}

/** Projects open in any tab. */
export async function lockedProjects(): Promise<Set<string>> {
  if (!navigator.locks) return new Set();
  const { held = [] } = await navigator.locks.query();
  return new Set(held.flatMap(({ name }) => (name?.startsWith('vyro-project-') ? [name.slice('vyro-project-'.length)] : [])));
}
