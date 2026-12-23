import { app, Notification } from 'electron';
import type { Notice } from '../planning/planner';

/** The installer gives its Start menu shortcut this ID, which Windows needs for notifications. */
const APP_ID = 'io.github.arnav-shrivastava.link';

export function createNotifier(open: () => void): (notice: Notice) => void {
  if (app.isPackaged) app.setAppUserModelId(APP_ID);
  // Without a reference, a notification can be collected before it is clicked.
  const shown = new Set<Notification>();
  return ({ title, body }) => {
    if (!Notification.isSupported()) return;
    const notification = new Notification({ title, body });
    shown.add(notification);
    const forget = () => shown.delete(notification);
    notification.on('click', () => {
      forget();
      open();
    });
    notification.on('close', forget);
    notification.show();
    setTimeout(forget, 10 * 60_000).unref();
  };
}
