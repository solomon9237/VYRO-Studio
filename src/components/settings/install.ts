import { createStore } from '../../store/createStore.ts';

interface InstallEvent extends Event {
  prompt: () => Promise<unknown>;
}

/** Chrome offers to add the app by itself. The offer is kept until the user asks for it. */
export const install = createStore<{ offer: InstallEvent | null }>({ offer: null });

export function listenForInstall(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    install.set({ offer: event as InstallEvent });
  });
  addEventListener('appinstalled', () => install.set({ offer: null }));
}

export const isInstalled = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
