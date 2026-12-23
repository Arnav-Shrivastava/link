import { join } from 'node:path';
import { app, globalShortcut, nativeTheme, safeStorage, session } from 'electron';
import type { Outcome, SettingsView } from '../shared/ipc';
import { IDLE_TASK, type TaskView } from '../shared/task';
import { History } from './core/history';
import { KeyVault } from './core/key-vault';
import { checkKey } from './core/openai-key-check';
import { errorText } from './core/redact';
import { SettingsStore } from './core/settings-store';
import { platformDefaults } from './platform';
import { bindHotkeys } from './ui/hotkeys';
import { registerIpc } from './ui/ipc';
import { servePages } from './ui/pages';
import { createTray } from './ui/tray';
import { Windows } from './ui/windows';

const OK: Outcome = { ok: true };

function openAiBaseUrl(): string {
  const override = app.isPackaged ? undefined : process.env['LINK_OPENAI_BASE_URL'];
  return override ?? 'https://api.openai.com/v1';
}

/** Creates the services, connects them to the windows, and shows the first screen. */
export async function startLink(): Promise<void> {
  const profile = (name: string) => join(app.getPath('userData'), name);
  const settings = new SettingsStore(profile('settings.json'));
  const history = new History(profile('history.json'));
  const encryptionReady = await safeStorage.isAsyncEncryptionAvailable();
  const vault = new KeyVault(profile('openai-key.bin'), {
    isAvailable: () => encryptionReady,
    encrypt: (text) => safeStorage.encryptStringAsync(text),
    decrypt: async (data) => (await safeStorage.decryptStringAsync(data)).result,
  });
  const windows = new Windows();
  const task: TaskView = IDLE_TASK;
  let hotkeyProblem: string | null = null;

  const settingsView = (): SettingsView => ({
    settings: settings.current,
    hasKey: vault.hasKey(),
    hotkey: settings.current.hotkey ?? platformDefaults.hotkey,
    voiceHotkey: settings.current.voiceHotkey ?? platformDefaults.voiceHotkey,
    hotkeyProblem,
    speech: { state: 'missing', progress: 0, sizeMb: 44, message: null },
    appVersion: app.getVersion(),
  });
  const pushSettings = () => {
    windows.push('settings', settingsView(), ['settings', 'pill']);
  };
  const applySettings = () => {
    nativeTheme.themeSource = settings.current.theme;
    const { hotkey, voiceHotkey } = settingsView();
    hotkeyProblem = bindHotkeys([
      { accelerator: hotkey, run: togglePill },
      { accelerator: voiceHotkey, run: () => void windows.showPill(true) },
    ]);
  };
  const togglePill = () => {
    if (!settings.current.onboarded) void windows.showSettings();
    else if (windows.get('pill')?.isFocused()) windows.get('pill')?.hide();
    else void windows.showPill(false);
  };
  const later: Outcome = { ok: false, message: 'This arrives in a later milestone.' };

  session.defaultSession.setPermissionCheckHandler(
    (contents, permission) =>
      permission === 'media' && !!contents && windows.roleOf(contents.id) === 'pill',
  );
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const audioOnly =
      permission === 'media' &&
      'mediaTypes' in details &&
      details.mediaTypes.every((type) => type === 'audio');
    callback(audioOnly && windows.roleOf(contents.id) === 'pill');
  });

  servePages();
  registerIpc((id) => windows.roleOf(id), {
    'task:submit': () => later,
    'task:decide': () => later,
    'task:stop': () => later,
    'task:resume': () => later,
    'task:next': () => later,
    'task:get': () => task,
    'pill:height': (height) => {
      windows.setPillHeight(height);
      return OK;
    },
    'pill:hide': () => {
      windows.get('pill')?.hide();
      return OK;
    },
    'pill:settings': async () => {
      await windows.showSettings();
      return OK;
    },
    'speech:transcribe': () => ({ ok: false, message: 'Speech arrives in the next milestone.' }),
    'settings:get': settingsView,
    'settings:update': (patch) => {
      const previous = settings.current;
      settings.update(patch);
      applySettings();
      let outcome = OK;
      if (hotkeyProblem && (patch.hotkey !== undefined || patch.voiceHotkey !== undefined)) {
        // Keep the shortcut that worked rather than leaving the user without one.
        outcome = { ok: false, message: hotkeyProblem };
        settings.update({ hotkey: previous.hotkey, voiceHotkey: previous.voiceHotkey });
        applySettings();
      }
      pushSettings();
      return outcome;
    },
    'settings:finish': async () => {
      settings.update({ onboarded: true });
      pushSettings();
      windows.get('settings')?.close();
      await windows.showPill(false);
      return OK;
    },
    'key:save': async (key) => {
      const result = await checkKey(openAiBaseUrl(), key, settings.current.model);
      if (!result.ok) return result;
      try {
        await vault.save(key);
      } catch (error) {
        return { ok: false, message: errorText(error) };
      }
      pushSettings();
      return OK;
    },
    'key:delete': () => {
      vault.delete();
      pushSettings();
      return OK;
    },
    'history:get': () => history.list(),
    'history:clear': () => {
      history.clear();
      return OK;
    },
    'speech:install': () => later,
    'speech:remove': () => later,
    'permissions:get': () => ({
      accessibility: 'not_required',
      screen_recording: 'not_required',
      microphone: 'not_required',
    }),
    'permissions:open': () => later,
  });

  const tray = createTray({
    open: () =>
      void (settings.current.onboarded ? windows.showPill(false) : windows.showSettings()),
    settings: () => void windows.showSettings(),
    templateIcon: platformDefaults.templateTrayIcon,
  });
  app.on('second-instance', togglePill);
  // Link lives in the tray, so closing its windows does not quit it.
  app.on('window-all-closed', () => undefined);
  app.on('before-quit', () => {
    windows.prepareToQuit();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    tray.destroy();
  });

  applySettings();
  windows.createPill();
  if (settings.current.onboarded) await windows.showPill(false);
  else await windows.showSettings();
}
