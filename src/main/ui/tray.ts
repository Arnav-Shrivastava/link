import { join } from 'node:path';
import { app, Menu, nativeImage, Tray } from 'electron';

export function createTray(actions: {
  open: () => void;
  settings: () => void;
  templateIcon: boolean;
}): Tray {
  const folder = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'build');
  const file = actions.templateIcon ? 'trayTemplate.png' : 'tray.png';
  const tray = new Tray(nativeImage.createFromPath(join(folder, file)));
  tray.setToolTip('Link');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Link', click: actions.open },
      { label: 'Settings', click: actions.settings },
      { type: 'separator' },
      { label: 'Quit Link', role: 'quit' },
    ]),
  );
  tray.on('click', actions.open);
  return tray;
}
