export interface PlatformDefaults {
  hotkey: string;
  voiceHotkey: string;
  templateTrayIcon: boolean;
}

const mac = process.platform === 'darwin';

export const platformDefaults: PlatformDefaults = mac
  ? { hotkey: 'Alt+Space', voiceHotkey: 'Alt+Shift+Space', templateTrayIcon: true }
  : { hotkey: 'Ctrl+Space', voiceHotkey: 'Ctrl+Shift+Space', templateTrayIcon: false };
