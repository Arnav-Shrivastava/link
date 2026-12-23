import type { Inspection } from '../../src/shared/helper-protocol';
import type { UiElement, WindowInfo } from '../../src/shared/ui-tree';
import type { PlatformAdapter } from '../../src/main/platform/adapter';
import type { TaskScreen } from '../../src/main/task/controller';

export const appWindow = (change: Partial<WindowInfo> = {}): WindowInfo => ({
  handle: '100',
  title: 'Notes',
  appName: 'notepad',
  processId: 42,
  bounds: { x: 0, y: 0, width: 800, height: 600 },
  elevated: false,
  ...change,
});

export const element = (change: Partial<UiElement> = {}): UiElement => ({
  id: 1,
  parentId: null,
  role: 'button',
  name: 'Back',
  value: null,
  bounds: { x: 10, y: 10, width: 40, height: 20 },
  enabled: true,
  focused: false,
  isPassword: false,
  ...change,
});

export const inspection = (
  change: Partial<UiElement> | null = {},
  window: WindowInfo | null = appWindow(),
): Inspection => ({ element: change && element(change), window, covered: false });

export interface FakeAdapter extends PlatformAdapter {
  calls: string[];
  live: Inspection;
  interrupt: (reason: 'mouse' | 'escape') => void;
}

/** Records every call and answers with whatever `live` holds. */
export function fakeAdapter(window: WindowInfo | null = appWindow()): FakeAdapter {
  const listeners = new Set<(reason: 'mouse' | 'escape') => void>();
  const calls: string[] = [];
  const log =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args.map((arg) => JSON.stringify(arg))].join(' '));
      return Promise.resolve();
    };
  const adapter: FakeAdapter = {
    calls,
    live: inspection({}, window),
    interrupt: (reason) => {
      for (const listener of listeners) listener(reason);
    },
    isElevated: () => Promise.resolve(false),
    getPermissions: () =>
      Promise.resolve({
        accessibility: 'not_required',
        screen_recording: 'not_required',
        microphone: 'not_required',
      }),
    openPermissionSettings: log('openPermissionSettings'),
    getActiveWindow: () => Promise.resolve(window),
    listWindows: () => Promise.resolve(window ? [window] : []),
    listApps: () =>
      Promise.resolve([
        { id: 'np', name: 'Notepad' },
        { id: 'pw', name: 'Bitwarden' },
        { id: 'term', name: 'Terminal' },
      ]),
    launchApp: log('launchApp'),
    focusWindow: log('focusWindow'),
    captureWindow: () =>
      Promise.resolve({ png: Buffer.alloc(0), bounds: { x: 0, y: 0, width: 1, height: 1 } }),
    readUiTree: () =>
      Promise.resolve({
        snapshotId: 's1',
        window: window ?? appWindow(),
        elements: [],
        truncated: false,
      }),
    inspect: () => Promise.resolve(adapter.live),
    watch: log('watch'),
    click: log('click'),
    drag: log('drag'),
    scroll: log('scroll'),
    typeText: log('typeText'),
    pressKeys: log('pressKeys'),
    onInterrupt: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose: () => undefined,
  };
  return adapter;
}

const INPUT = /^(click|drag|scroll|typeText|pressKeys|launchApp)\b/;
export const inputs = (adapter: FakeAdapter) => adapter.calls.filter((call) => INPUT.test(call));

export function fakeScreen(): TaskScreen & { hidden: number } {
  const screen = {
    hidden: 0,
    passThrough: <T>(work: () => Promise<T>) => work(),
    pointAt: () => Promise.resolve(),
    highlight: () => undefined,
    annotate: () => Promise.resolve(),
    clear: () => undefined,
    setWorking: () => undefined,
    hidePill: () => {
      screen.hidden++;
    },
  };
  return screen;
}
