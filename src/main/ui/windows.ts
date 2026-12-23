import { join } from 'node:path';
import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron';
import type { PushEvents, WindowRole } from '../../shared/ipc';
import type { TaskScreen } from '../task/controller';
import { pageUrl } from './pages';

const PILL_WIDTH = 680;
const PILL_HEIGHT = 84;

/** Creates Link's windows and remembers which role each one has. */
export class Windows implements TaskScreen {
  readonly #byRole = new Map<WindowRole, BrowserWindow>();
  readonly #loading = new Map<WindowRole, Promise<void>>();
  #quitting = false;

  prepareToQuit(): void {
    this.#quitting = true;
  }

  roleOf(webContentsId: number): WindowRole | null {
    for (const [role, window] of this.#byRole) {
      if (!window.isDestroyed() && window.webContents.id === webContentsId) return role;
    }
    return null;
  }

  get(role: WindowRole): BrowserWindow | null {
    const window = this.#byRole.get(role);
    return window && !window.isDestroyed() ? window : null;
  }

  push<E extends keyof PushEvents>(event: E, value: PushEvents[E], roles: WindowRole[]): void {
    for (const role of roles) this.get(role)?.webContents.send(`push:${event}`, value);
  }

  #create(role: WindowRole, options: BrowserWindowConstructorOptions): BrowserWindow {
    const window = new BrowserWindow({
      show: false,
      title: 'Link',
      autoHideMenuBar: true,
      ...options,
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        // Push-to-talk and the overlay must keep running while another app has focus.
        backgroundThrottling: false,
      },
    });
    this.#byRole.set(role, window);
    this.#loading.set(role, window.loadURL(pageUrl(role)));
    window.on('closed', () => {
      if (this.#byRole.get(role) === window) this.#byRole.delete(role);
    });
    return window;
  }

  createPill(): BrowserWindow {
    const window = this.#create('pill', {
      width: PILL_WIDTH,
      height: PILL_HEIGHT,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
    });
    window.setAlwaysOnTop(true, 'pop-up-menu');
    window.on('close', (event) => {
      if (this.#quitting) return;
      event.preventDefault();
      window.hide();
    });
    return window;
  }

  async showPill(listen: boolean): Promise<void> {
    const pill = this.get('pill') ?? this.createPill();
    await this.#loading.get('pill');
    if (!pill.isVisible()) {
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      const { height } = pill.getBounds();
      pill.setBounds({
        x: Math.round(area.x + (area.width - PILL_WIDTH) / 2),
        y: area.y + 12,
        width: PILL_WIDTH,
        height,
      });
      pill.show();
    }
    this.focusPill();
    this.push('shown', { listen }, ['pill']);
  }

  focusPill(): void {
    const pill = this.get('pill');
    if (!pill) return;
    pill.setFocusable(true);
    pill.setSkipTaskbar(true);
    pill.focus();
  }

  hidePill(): void {
    this.get('pill')?.hide();
  }

  setWorking(working: boolean): void {
    const pill = this.get('pill');
    if (!pill) return;
    // Clicking Approve must not take focus from the app, or its open menus would close.
    pill.setFocusable(!working);
    pill.setSkipTaskbar(true);
    pill.setAlwaysOnTop(true, 'pop-up-menu');
    // Keeps Link's own windows out of the screenshots it takes.
    pill.setContentProtection(working);
  }

  async passThrough<T>(work: () => Promise<T>): Promise<T> {
    const pill = this.get('pill');
    pill?.setIgnoreMouseEvents(true);
    try {
      return await work();
    } finally {
      pill?.setIgnoreMouseEvents(false);
    }
  }

  // The overlay arrives with milestone 4.
  pointAt(): Promise<void> {
    return Promise.resolve();
  }
  annotate(): Promise<void> {
    return Promise.resolve();
  }
  highlight(): void {}
  clear(): void {}

  setPillHeight(height: number): void {
    const pill = this.get('pill');
    if (!pill) return;
    const { x, y } = pill.getBounds();
    const { workArea } = screen.getDisplayMatching(pill.getBounds());
    pill.setBounds({ x, y, width: PILL_WIDTH, height: Math.min(height, workArea.height - 24) });
  }

  async showSettings(): Promise<void> {
    const window =
      this.get('settings') ??
      this.#create('settings', {
        width: 880,
        height: 680,
        minWidth: 640,
        minHeight: 520,
        backgroundColor: '#10161f',
      });
    await this.#loading.get('settings');
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
}
