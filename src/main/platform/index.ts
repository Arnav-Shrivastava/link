import { join } from 'node:path';
import { app, screen, shell, systemPreferences } from 'electron';
import type { Rect } from '../../shared/geometry';
import type { PermissionName } from '../../shared/ipc';
import type { PlatformAdapter } from './adapter';
import { HelperAdapter } from './helper-adapter';

export interface PlatformDefaults {
  hotkey: string;
  voiceHotkey: string;
  templateTrayIcon: boolean;
  /** Shortcuts use Command where Windows uses Ctrl. */
  macKeys: boolean;
}

const mac = process.platform === 'darwin';

export const platformDefaults: PlatformDefaults = mac
  ? { hotkey: 'Alt+Space', voiceHotkey: 'Alt+Shift+Space', templateTrayIcon: true, macKeys: true }
  : {
      hotkey: 'Ctrl+Space',
      voiceHotkey: 'Ctrl+Shift+Space',
      templateTrayIcon: false,
      macKeys: false,
    };

const MAC_PANES: Record<PermissionName, string> = {
  accessibility: 'Privacy_Accessibility',
  screen_recording: 'Privacy_ScreenCapture',
  microphone: 'Privacy_Microphone',
};

/** Converts adapter coordinates to the units of Electron's windows. macOS uses the same for both. */
export const toWindowUnits = (rect: Rect): Rect =>
  mac ? rect : screen.screenToDipRect(null, rect);

function helperPath(): string {
  const file = mac ? 'link-helper' : 'link-helper.exe';
  return app.isPackaged
    ? join(process.resourcesPath, 'helper', file)
    : join(app.getAppPath(), 'native', 'dist', file);
}

export function createAdapter(): PlatformAdapter {
  return new HelperAdapter({
    command: helperPath(),
    // The helper refuses to act on windows that belong to this process.
    args: ['--owner', String(process.pid)],
    microphone: () => {
      if (!mac) return 'not_required';
      return systemPreferences.getMediaAccessStatus('microphone') === 'granted'
        ? 'granted'
        : 'missing';
    },
    openPermission: async (permission) => {
      if (!mac) return;
      if (permission === 'microphone') await systemPreferences.askForMediaAccess('microphone');
      await shell.openExternal(
        `x-apple.systempreferences:com.apple.preference.security?${MAC_PANES[permission]}`,
      );
    },
  });
}
