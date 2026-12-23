import type { Point } from '../../shared/geometry';
import type { Inspection } from '../../shared/helper-protocol';
import type { PermissionName, PermissionState } from '../../shared/ipc';
import type { Snapshot, WindowInfo } from '../../shared/ui-tree';
import type {
  InspectTarget,
  InstalledApp,
  MouseButton,
  PlatformAdapter,
  Screenshot,
  WatchMode,
} from './adapter';
import { HelperClient } from './helper-client';

export interface HelperOptions {
  command: string;
  args: readonly string[];
  microphone: () => PermissionState;
  openPermission: (permission: PermissionName) => Promise<void>;
}

/** The adapter for both systems: each helper speaks the same protocol. */
export class HelperAdapter implements PlatformAdapter {
  readonly #client: HelperClient;
  readonly #listeners = new Set<(reason: 'mouse' | 'escape') => void>();

  constructor(private readonly options: HelperOptions) {
    this.#client = new HelperClient(options.command, options.args, (event) => {
      const reason = event === 'escape_pressed' ? 'escape' : 'mouse';
      for (const listener of this.#listeners) listener(reason);
    });
  }

  async isElevated(): Promise<boolean> {
    return (await this.#client.request('hello')).elevated;
  }

  async getPermissions(): Promise<Record<PermissionName, PermissionState>> {
    const states = await this.#client.request('permissions');
    return { ...states, microphone: this.options.microphone() };
  }

  openPermissionSettings(permission: PermissionName): Promise<void> {
    return this.options.openPermission(permission);
  }

  async getActiveWindow(): Promise<WindowInfo | null> {
    return (await this.#client.request('activeWindow')).window;
  }

  async listWindows(): Promise<WindowInfo[]> {
    return (await this.#client.request('listWindows')).windows;
  }

  async listApps(): Promise<InstalledApp[]> {
    return (await this.#client.request('listApps')).apps;
  }

  async launchApp(id: string): Promise<void> {
    await this.#client.request('launchApp', { id });
  }

  async focusWindow(handle: string): Promise<void> {
    await this.#client.request('focusWindow', { handle });
  }

  async captureWindow(handle: string): Promise<Screenshot> {
    const { png, bounds } = await this.#client.request('capture', { handle });
    return { png: Buffer.from(png, 'base64'), bounds };
  }

  readUiTree(handle: string): Promise<Snapshot> {
    return this.#client.request('tree', { handle });
  }

  inspect(target: InspectTarget): Promise<Inspection> {
    const flat = target.by === 'point' ? { by: 'point', ...target.point } : target;
    return this.#client.request('inspect', { target: flat });
  }

  async watch(mode: WatchMode): Promise<void> {
    await this.#client.request('watch', { mode });
  }

  async click(handle: string, point: Point, button: MouseButton, count: 1 | 2): Promise<void> {
    await this.#client.request('click', { handle, ...point, button, count });
  }

  async drag(handle: string, from: Point, to: Point): Promise<void> {
    const params = { handle, fromX: from.x, fromY: from.y, toX: to.x, toY: to.y };
    await this.#client.request('drag', params);
  }

  async scroll(handle: string, point: Point, deltaX: number, deltaY: number): Promise<void> {
    await this.#client.request('scroll', { handle, ...point, deltaX, deltaY });
  }

  async typeText(handle: string, text: string): Promise<void> {
    await this.#client.request('type', { handle, text }, 20_000 + text.length * 60);
  }

  async pressKeys(handle: string, keys: readonly string[]): Promise<void> {
    await this.#client.request('keys', { handle, keys });
  }

  onInterrupt(listener: (reason: 'mouse' | 'escape') => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  dispose(): void {
    this.#client.dispose();
  }
}
