import type { Point, Rect } from '../../shared/geometry';
import type { Snapshot, WindowInfo } from '../../shared/ui-tree';

export type PermissionName = 'accessibility' | 'screen_recording' | 'microphone';
export type PermissionState = 'granted' | 'missing' | 'not_required';
export type MouseButton = 'left' | 'right';

export interface Screenshot {
  /** Held in memory only. Screenshots are never written to disk. */
  png: Uint8Array;
  /** The physical-pixel area of the desktop that the image covers. */
  bounds: Rect;
}

/**
 * The only operating-system-aware surface in Link. Shared code receives an adapter and never
 * checks the platform itself. Coordinates are physical pixels on the virtual desktop.
 */
export interface PlatformAdapter {
  readonly defaultHotkey: string;

  getPermissions(): Promise<Record<PermissionName, PermissionState>>;
  openPermissionSettings(permission: PermissionName): Promise<void>;

  getActiveWindow(): Promise<WindowInfo | null>;
  listWindows(): Promise<WindowInfo[]>;
  focusWindow(handle: string): Promise<void>;
  openApp(name: string): Promise<void>;

  /** Link's own windows must never appear in the result. */
  captureWindow(handle: string): Promise<Screenshot>;
  readUiTree(handle: string): Promise<Snapshot>;

  click(point: Point, button: MouseButton, count: 1 | 2): Promise<void>;
  drag(from: Point, to: Point): Promise<void>;
  scroll(point: Point | null, deltaX: number, deltaY: number): Promise<void>;
  /** Rejects if focus is on a password field, an elevated window, or secure input is active. */
  typeText(text: string): Promise<void>;
  pressKeys(keys: readonly string[]): Promise<void>;

  /** Fires for real user input only, not for input that Link generates. */
  onUserInterrupt(listener: (reason: 'mouse_moved' | 'escape') => void): () => void;
  dispose(): Promise<void>;
}
