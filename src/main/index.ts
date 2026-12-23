import { app } from 'electron';
import { registerPageScheme } from './ui/pages';

const profileFolder = process.env['LINK_USER_DATA_DIR'];
if (!app.isPackaged && profileFolder) app.setPath('userData', profileFolder);

app.enableSandbox();
registerPageScheme();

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

if (app.requestSingleInstanceLock()) {
  // Never await this at the top level: Electron emits "ready" only after this module has loaded.
  void app.whenReady().then(async () => {
    const { startLink } = await import('./link');
    await startLink();
  });
} else {
  app.quit();
}
