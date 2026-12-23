import type { Point, Rect } from '../../shared/geometry';
import type { Inspection } from '../../shared/helper-protocol';
import type { PermissionName, PermissionState } from '../../shared/ipc';
import type { Snapshot, WindowInfo } from '../../shared/ui-tree';

export type MouseButton = 'left' | 'right';

export interface Screenshot {
  /** Held in memory only. Screenshots are never written to disk. */
  png: Buffer;
  /** The area of the desktop that the image covers. */
  bounds: Rect;
}

export interface InstalledApp {
  id: string;
  name: string;
}

export type InspectTarget =
  | { by: 'element'; snapshotId: string; id: number }
  | { by: 'point'; point: Point }
  | { by: 'focus' };

/**
 * What the helper watches for. `escape` stops on Esc, `full` also stops on mouse movement.
 * Input is refused while watching is off, and after an interruption until it is set again.
 */
export type WatchMode = 'off' | 'escape' | 'full';

/**
 * The only operating-system-aware surface in Link. Shared code receives an adapter and never
 * checks the platform itself. Coordinates are in the units that the system uses for input:
 * physical pixels on Windows, points on macOS.
 *
 * Only `src/main/task/actor.ts` may call the input methods, after the safety check.
 */
export interface PlatformAdapter {
  /** True when Link itself runs with administrator rights, which it refuses to work with. */
  isElevated(): Promise<boolean>;
  getPermissions(): Promise<Record<PermissionName, PermissionState>>;
  openPermissionSettings(permission: PermissionName): Promise<void>;

  getActiveWindow(): Promise<WindowInfo | null>;
  listWindows(): Promise<WindowInfo[]>;
  listApps(): Promise<InstalledApp[]>;
  launchApp(id: string): Promise<void>;
  focusWindow(handle: string): Promise<void>;

  captureWindow(handle: string): Promise<Screenshot>;
  readUiTree(handle: string): Promise<Snapshot>;
  inspect(target: InspectTarget): Promise<Inspection>;

  watch(mode: WatchMode): Promise<void>;
  click(handle: string, point: Point, button: MouseButton, count: 1 | 2): Promise<void>;
  drag(handle: string, from: Point, to: Point): Promise<void>;
  scroll(handle: string, point: Point, deltaX: number, deltaY: number): Promise<void>;
  typeText(handle: string, text: string): Promise<void>;
  pressKeys(handle: string, keys: readonly string[]): Promise<void>;

  /** Fires for the user's own input only, never for input that Link generates. */
  onInterrupt(listener: (reason: 'mouse' | 'escape') => void): () => void;
  dispose(): void;
}
