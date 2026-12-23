import { screen, systemPreferences, type BrowserWindow } from 'electron';
import type { Rect } from '../../shared/geometry';
import type { OverlayMark } from '../../shared/task';
import { toWindowUnits } from '../platform';
import type { MarkAction } from '../task/controller';
import { EMPTY_SCENE, layOut, type Scene } from './overlay-layout';

const MOVE_MS = 240;
const FADE_MS = 220;

interface Sheet {
  bounds: Rect;
  window: BrowserWindow;
  loaded: Promise<void>;
}

/** One transparent window per display. They let every click through and never take focus. */
export class Overlays {
  #sheets: Sheet[] = [];
  #scene: Scene = EMPTY_SCENE;
  #hide: NodeJS.Timeout | null = null;

  constructor(
    private readonly create: (bounds: Rect) => Omit<Sheet, 'bounds'>,
    private readonly keepOnTop: () => void,
  ) {
    const rebuild = () => {
      this.#destroy();
    };
    screen.on('display-added', rebuild);
    screen.on('display-removed', rebuild);
    screen.on('display-metrics-changed', rebuild);
  }

  owns(webContentsId: number): boolean {
    return this.#sheets.some(
      ({ window }) => !window.isDestroyed() && window.webContents.id === webContentsId,
    );
  }

  /** Opens the windows ahead of time, so that the first mark is not late. */
  prepare(): void {
    if (this.#sheets.length > 0) return;
    this.#sheets = screen
      .getAllDisplays()
      .map(({ bounds }) => ({ bounds, ...this.create(bounds) }));
  }

  async pointAt(target: Rect): Promise<void> {
    const rect = toWindowUnits(target);
    await this.#draw({ marks: [], pointer: middle(rect) });
    await this.#motion();
  }

  highlight(target: Rect, critical: boolean): void {
    const rect = toWindowUnits(target);
    void this.#draw({
      marks: [{ shape: 'box', rect, label: null, tone: critical ? 'warning' : 'accent' }],
      pointer: middle(rect),
    });
  }

  async annotate(action: MarkAction, target: Rect): Promise<void> {
    const rect = toWindowUnits(target);
    const mark: OverlayMark = {
      shape: action.type === 'point' ? 'none' : action.shape,
      rect,
      label: action.label,
      tone: 'accent',
    };
    await this.#draw({ marks: [mark], pointer: action.type === 'point' ? middle(rect) : null });
    await this.#motion();
  }

  clear(): void {
    if (this.#scene === EMPTY_SCENE) return;
    void this.#draw(EMPTY_SCENE);
  }

  async #draw(scene: Scene): Promise<void> {
    this.#scene = scene;
    if (this.#hide) clearTimeout(this.#hide);
    this.#hide = null;
    if (scene !== EMPTY_SCENE) this.prepare();
    const sheets = this.#sheets;
    await Promise.all(sheets.map(({ loaded }) => loaded));
    // Something newer was drawn, or the displays changed, while the pages loaded.
    if (this.#scene !== scene || this.#sheets !== sheets) return;
    const views = layOut(
      scene,
      sheets.map(({ bounds }) => bounds),
    );
    sheets.forEach(({ window }, index) => {
      const view = views[index];
      if (!view || window.isDestroyed()) return;
      window.webContents.send('push:overlay', view);
      if (view.marks.length === 0 && !view.pointer) return;
      if (!window.isVisible()) window.showInactive();
      // Other always-on-top windows may have been raised since the last mark.
      window.moveTop();
    });
    if (scene === EMPTY_SCENE) {
      this.#hide = setTimeout(() => {
        for (const { window } of this.#sheets) if (!window.isDestroyed()) window.hide();
      }, FADE_MS);
    } else this.keepOnTop();
  }

  #motion(): Promise<void> {
    const reduced = systemPreferences.getAnimationSettings().prefersReducedMotion;
    return new Promise((resolve) => setTimeout(resolve, reduced ? 0 : MOVE_MS));
  }

  #destroy(): void {
    const old = this.#sheets;
    this.#sheets = [];
    for (const { window } of old) if (!window.isDestroyed()) window.destroy();
  }
}

const middle = (rect: Rect) => ({
  x: Math.round(rect.x + rect.width / 2),
  y: Math.round(rect.y + rect.height / 2),
});
