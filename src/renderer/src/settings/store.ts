import { create } from 'zustand';
import type { SettingsView } from '../../../shared/ipc';
import type { SettingsPatch } from '../../../shared/settings';
import { link } from '../ui/link';

interface SettingsState {
  view: SettingsView | null;
  problem: string | null;
}

export const useSettings = create<SettingsState>(() => ({ view: null, problem: null }));

link.on('settings', (view) => {
  useSettings.setState({ view });
});
void link.request('settings:get').then((view) => {
  useSettings.setState({ view });
});

export async function save(patch: SettingsPatch): Promise<void> {
  try {
    const result = await link.request('settings:update', patch);
    useSettings.setState({ problem: result.ok ? null : result.message });
  } catch {
    useSettings.setState({ problem: 'That value is not valid, so nothing was changed.' });
  }
}
