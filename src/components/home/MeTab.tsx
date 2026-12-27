import { Cloud, Settings } from 'lucide-react';
import { account } from '../../account/account.ts';
import { useStore } from '../../store/createStore.ts';
import { preferences } from '../../store/preferences.ts';
import { ui } from '../../store/ui.ts';
import { AccountScreen } from '../account/AccountScreen.tsx';
import { Button } from '../ui/controls.tsx';

export function MeTab() {
  const status = useStore(account, (state) => state.status);
  const name = useStore(preferences, (state) => state.displayName.trim());
  return (
    <div className="space-y-6">
      {status === 'off' ? (
        <div className="mx-auto max-w-sm pt-4">
          <h1 className="text-2xl font-medium">{name || 'Me'}</h1>
          <p className="mt-1.5 text-sm text-dim">Everything you make is kept on this device.</p>
        </div>
      ) : <AccountScreen />}
      <div className="mx-auto grid max-w-sm gap-2">
        <Button onClick={() => ui.set({ dialog: 'settings' })}><Settings size={17} aria-hidden />Settings</Button>
        <Button onClick={() => ui.set({ homeSheet: 'space' })}><Cloud size={17} aria-hidden />Storage on this device</Button>
      </div>
    </div>
  );
}
