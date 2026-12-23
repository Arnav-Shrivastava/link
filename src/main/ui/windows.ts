import { join } from 'node:path';
import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron';
import type { Page } from '../../shared/assistant';
import type { PushEvents, WindowRole } from '../../shared/ipc';
import type { Rect } from '../../shared/geometry';
import type { MarkAction, TaskScreen } from '../task/controller';
import { Overlays } from './overlays';
import { pageUrl } from './pages';

const PILL_WIDTH = 680;
const PILL_HEIGHT = 84;

/** Creates Link's windows and remembers which role each one has. */
export class Windows implements TaskScreen {
  readonly #byRole = new Map<WindowRole, BrowserWindow>();
  readonly #loading = new Map<WindowRole, Promise<void>>();
  readonly #overlays = new Overlays(
    (bounds) => this.#createOverlay(bounds),
    () => this.get('pill')?.moveTop(),
  );
  #quitting = false;

  prepareToQuit(): void {
    this.#quitting = true;
  }

  roleOf(webContentsId: number): WindowRole | null {
    for (const [role, window] of this.#byRole) {
      if (!window.isDestroyed() && window.webContents.id === webContentsId) return role;
    }
    return this.#overlays.owns(webContentsId) ? 'overlay' : null;
  }

  get(role: WindowRole): BrowserWindow | null {
    const window = this.#byRole.get(role);
    return window && !window.isDestroyed() ? window : null;
  }

  push<E extends keyof PushEvents>(event: E, value: PushEvents[E], roles: WindowRole[]): void {
    for (const role of roles) this.get(role)?.webContents.send(`push:${event}`, value);
  }

  #create(role: WindowRole, options: BrowserWindowConstructorOptions): BrowserWindow {
    const window = this.#open(options);
    this.#byRole.set(role, window);
    this.#loading.set(role, window.loadURL(pageUrl(role)));
    window.on('closed', () => {
      if (this.#byRole.get(role) === window) this.#byRole.delete(role);
    });
    return window;
  }

  #createOverlay(bounds: Rect): { window: BrowserWindow; loaded: Promise<void> } {
    const window = this.#open({
      ...bounds,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      focusable: false,
      fullscreenable: false,
      skipTaskbar: true,
      enableLargerThanScreen: true,
    });
    // Above everything, but clicks go to whatever is underneath.
    window.setAlwaysOnTop(true, 'screen-saver');
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.setIgnoreMouseEvents(true);
    window.setContentProtection(true);
    window.setBounds(bounds);
    return { window, loaded: window.loadURL(pageUrl('overlay')) };
  }

  #open(options: BrowserWindowConstructorOptions): BrowserWindow {
    return new BrowserWindow({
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
    if (working) this.#overlays.prepare();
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

  pointAt(bounds: Rect): Promise<void> {
    return this.#overlays.pointAt(bounds);
  }
  annotate(action: MarkAction, bounds: Rect): Promise<void> {
    return this.#overlays.annotate(action, bounds);
  }
  highlight(bounds: Rect, critical: boolean): void {
    this.#overlays.highlight(bounds, critical);
  }
  clear(): void {
    this.#overlays.clear();
  }

  setPillHeight(height: number): void {
    const pill = this.get('pill');
    if (!pill) return;
    const { x, y } = pill.getBounds();
    const { workArea } = screen.getDisplayMatching(pill.getBounds());
    pill.setBounds({ x, y, width: PILL_WIDTH, height: Math.min(height, workArea.height - 24) });
  }

  async showMain(page: Page): Promise<void> {
    const window =
      this.get('settings') ??
      this.#create('settings', {
        width: 1120,
        height: 720,
        minWidth: 720,
        minHeight: 520,
        backgroundColor: '#10161f',
      });
    await this.#loading.get('settings');
    this.push('page', page, ['settings']);
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
}
