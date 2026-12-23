import { join } from 'node:path';
import { app, BrowserWindow, session } from 'electron';

const profileDir = process.env['LINK_USER_DATA_DIR'];
if (!app.isPackaged && profileDir) app.setPath('userData', profileDir);

app.enableSandbox();

// Link shows only its own bundled pages: no navigation, popups or embedded web content.
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
});

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 720,
    height: 420,
    show: false,
    title: 'Link',
    backgroundColor: '#10161f',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.once('ready-to-show', () => {
    window.show();
  });

  const devServer = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devServer) await window.loadURL(devServer);
  else await window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

async function start(): Promise<void> {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);
  await createWindow();
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    BrowserWindow.getAllWindows()[0]?.focus();
  });
  app.on('window-all-closed', () => {
    app.quit();
  });
  // Never await this at the top level: Electron emits "ready" only after this module has loaded.
  void app.whenReady().then(start);
} else {
  app.quit();
}
