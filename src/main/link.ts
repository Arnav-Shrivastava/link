import { join } from 'node:path';
import {
  app,
  dialog,
  globalShortcut,
  nativeTheme,
  net,
  safeStorage,
  session,
  shell,
  type OpenDialogOptions,
} from 'electron';
import type { Outcome, SettingsView } from '../shared/ipc';
import { KeyVault, type Encryption } from './core/key-vault';
import { checkKey } from './core/openai-key-check';
import { createAgent } from './agent/loop';
import { createServices } from './assistant/services';
import { createModelClient } from './agent/client';
import { prepareImage } from './agent/images';
import { createResponder } from './core/openai';
import { chargeFor, estimateCost, transcriptionCharge, type TokenUsage } from './core/prices';
import { writeFileAtomic } from './core/json-file';
import { errorText } from './core/redact';
import { SettingsStore } from './core/settings-store';
import { createAdapter, platformDefaults } from './platform';
import { runCommand } from './platform/run-command';
import { readPdf } from './study/read-pdf';
import { SpeechService } from './speech/service';
import { TaskController } from './task/controller';
import { bindHotkeys } from './ui/hotkeys';
import { registerIpc } from './ui/ipc';
import { createNotifier } from './ui/notify';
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
  const encryptionReady = await safeStorage.isAsyncEncryptionAvailable();
  const encryption: Encryption = {
    isAvailable: () => encryptionReady,
    encrypt: (text) => safeStorage.encryptStringAsync(text),
    decrypt: async (data) => (await safeStorage.decryptStringAsync(data)).result,
  };
  const vault = new KeyVault(profile('openai-key.bin'), encryption);
  const windows = new Windows();
  let hotkeyProblem: string | null = null;

  const settingsView = (): SettingsView => ({
    settings: settings.current,
    hasKey: vault.hasKey(),
    hotkey: settings.current.hotkey ?? platformDefaults.hotkey,
    voiceHotkey: settings.current.voiceHotkey ?? platformDefaults.voiceHotkey,
    hotkeyProblem,
    speech: speech.view,
    appVersion: app.getVersion(),
  });
  const pushSettings = () => {
    windows.push('settings', settingsView(), ['settings', 'pill']);
  };
  const applySettings = () => {
    nativeTheme.themeSource = settings.current.theme;
    // A development copy must not add itself to the user's startup apps.
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: settings.current.startAtLogin });
    }
    const { hotkey, voiceHotkey } = settingsView();
    hotkeyProblem = bindHotkeys([
      { accelerator: hotkey, run: togglePill },
      { accelerator: voiceHotkey, run: () => void windows.showPill(true) },
    ]);
  };
  const togglePill = () => {
    if (!settings.current.onboarded) void windows.showMain('Home');
    else if (windows.get('pill')?.isFocused()) windows.get('pill')?.hide();
    else void windows.showPill(false);
  };
  const adapter = createAdapter();
  const priceFile = app.isPackaged
    ? join(process.resourcesPath, 'config', 'prices.json')
    : join(app.getAppPath(), 'config', 'prices.json');
  const pick = async (choice: OpenDialogOptions): Promise<string | null> => {
    const window = windows.get('settings');
    const { filePaths } = await (window
      ? dialog.showOpenDialog(window, choice)
      : dialog.showOpenDialog(choice));
    return filePaths[0] ?? null;
  };
  const testServer = app.isPackaged ? null : (process.env['LINK_TEST_SERVER'] ?? null);
  const services = await createServices({
    folder: app.getPath('userData'),
    encryption,
    settings: () => settings.current,
    onChange: (view) => {
      windows.push('assistant', view, ['settings']);
    },
    notify: createNotifier(() => void windows.showMain('Home')),
    adapter,
    prepareImage,
    createRespond: (spend) =>
      createResponder(openAiBaseUrl(), () => vault.read(), {
        check: () => {
          spend.check();
        },
        add: (model, usage, searches) => {
          spend.add(chargeFor(priceFile, model, usage, searches));
        },
      }),
    // With a stand-in server there is no sign-in page to show, only its redirect to follow.
    openBrowser: async (url) => {
      if (testServer) await net.fetch(url);
      else await shell.openExternal(url);
    },
    pickFolder: () => pick({ properties: ['openDirectory'] }),
    pickPdf: () =>
      pick({ properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }] }),
    readPdf,
    privateFolders: [app.getPath('userData')],
    testServer,
    runCommand,
    saveFile: async (name, content) => {
      const window = windows.get('settings');
      const options = { defaultPath: join(app.getPath('documents'), name) };
      const { filePath } = await (window
        ? dialog.showSaveDialog(window, options)
        : dialog.showSaveDialog(options));
      if (filePath) writeFileAtomic(filePath, content);
    },
  });
  const speech = new SpeechService(
    profile('speech'),
    openAiBaseUrl(),
    () => vault.read(),
    pushSettings,
    {
      check: () => {
        services.spend.check();
      },
      addSeconds: (seconds) => {
        services.spend.add(transcriptionCharge(priceFile, seconds));
      },
    },
  );
  const cost = (model: string, usage: TokenUsage) => estimateCost(priceFile, model, usage);
  const tasks = new TaskController({
    adapter,
    screen: windows,
    settings: () => settings.current,
    macKeys: platformDefaults.macKeys,
    addHistory: services.addHistory,
    localCommand: services.localCommand,
    onQuiet: () => {
      windows.push('quiet', null, ['pill']);
    },
    onChange: (view) => {
      windows.push('task', view, ['pill', 'settings']);
    },
    runAgent: services.createRouter({
      estimateCost: cost,
      useScreen: createAgent({
        adapter,
        askModel: createModelClient(services.respond),
        prepareImage,
        estimateCost: cost,
      }),
    }),
  });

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
    'task:submit': ({ text, guide, spoken }) => tasks.submit(text, guide, spoken),
    'task:decide': ({ id, decision }) => tasks.decide(id, decision),
    'task:stop': () => tasks.stop(),
    'task:escape': () => tasks.escape(),
    'task:resume': () => tasks.resume(),
    'task:next': () => tasks.next(),
    'task:get': () => tasks.view,
    'pill:height': (height) => {
      windows.setPillHeight(height);
      return OK;
    },
    'pill:focus': () => {
      windows.focusPill();
      return OK;
    },
    'pill:hide': () => {
      windows.get('pill')?.hide();
      return OK;
    },
    'pill:settings': async () => {
      await windows.showMain('Settings');
      return OK;
    },
    'speech:transcribe': async (samples) => {
      try {
        return { ok: true, text: await speech.transcribe(samples, settings.current.speechEngine) };
      } catch (error) {
        return { ok: false, message: errorText(error) };
      }
    },
    'settings:get': settingsView,
    'settings:update': (patch) => {
      const previous = settings.current;
      settings.update(patch);
      applySettings();
      services.settingsChanged();
      if (settings.current.paused) tasks.stop();
      tray.setPaused(settings.current.paused);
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
    ...services.handlers,
    'chat:send': async (text) => {
      // The pill shows progress and is the only place to approve anything.
      await windows.showPill(false);
      return tasks.submit(text, false);
    },
    'routine:run': async (id) => {
      const routine = services.routines().find((item) => item.id === id);
      if (!routine) return { ok: false, message: 'That routine is gone.' };
      await windows.showPill(false);
      return tasks.submit(`Start ${routine.name}`, false);
    },
    'speech:speaking': (speaking) => tasks.setSpeaking(speaking),
    'source:open': async (url) => {
      const cited = [
        ...tasks.view.sources,
        ...services.conversation.turns.flatMap((t) => t.sources),
      ];
      if (!/^https?:\/\//i.test(url) || !cited.some((source) => source.url === url)) {
        return { ok: false, message: 'Link can only open pages that its answers cite.' };
      }
      await shell.openExternal(url);
      return OK;
    },
    'speech:install': () => {
      void speech.install();
      return OK;
    },
    'speech:remove': () => {
      speech.remove();
      return OK;
    },
    'permissions:get': () => adapter.getPermissions(),
    'permissions:open': async (permission) => {
      await adapter.openPermissionSettings(permission);
      return OK;
    },
  });

  const tray = createTray({
    open: () =>
      void (settings.current.onboarded ? windows.showPill(false) : windows.showMain('Home')),
    home: () => void windows.showMain('Home'),
    settings: () => void windows.showMain('Settings'),
    pause: (paused) => {
      settings.update({ paused });
      if (paused) tasks.stop();
      tray.setPaused(paused);
      services.settingsChanged();
      pushSettings();
    },
    templateIcon: platformDefaults.templateTrayIcon,
  });
  tray.setPaused(settings.current.paused);
  app.on('second-instance', togglePill);
  // Link lives in the tray, so closing its windows does not quit it.
  app.on('window-all-closed', () => undefined);
  app.on('before-quit', () => {
    windows.prepareToQuit();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    tray.destroy();
    speech.dispose();
    adapter.dispose();
    services.dispose();
  });

  applySettings();
  windows.createPill();
  services.start();
  if (settings.current.onboarded) await windows.showPill(false);
  else await windows.showMain('Home');
}
