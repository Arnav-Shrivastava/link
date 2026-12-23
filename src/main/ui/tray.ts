import { join } from 'node:path';
import { app, Menu, nativeImage, Tray } from 'electron';

export function createTray(actions: {
  open: () => void;
  home: () => void;
  settings: () => void;
  pause: (paused: boolean) => void;
  templateIcon: boolean;
}): { setPaused(paused: boolean): void; destroy(): void } {
  const folder = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'build');
  const file = actions.templateIcon ? 'trayTemplate.png' : 'tray.png';
  const tray = new Tray(nativeImage.createFromPath(join(folder, file)));
  const setPaused = (paused: boolean) => {
    tray.setToolTip(paused ? 'Link (paused)' : 'Link');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Ask Link', click: actions.open },
        { label: 'Open Link', click: actions.home },
        { label: 'Settings', click: actions.settings },
        { type: 'separator' },
        {
          label: 'Pause everything',
          type: 'checkbox',
          checked: paused,
          click: () => {
            actions.pause(!paused);
          },
        },
        { type: 'separator' },
        { label: 'Quit Link', role: 'quit' },
      ]),
    );
  };
  tray.on('click', actions.open);
  return {
    setPaused,
    destroy: () => {
      tray.destroy();
    },
  };
}
