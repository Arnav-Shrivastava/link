import { globalShortcut } from 'electron';

interface Binding {
  accelerator: string;
  run: () => void;
}

/** Registers the global hotkeys. Returns a message when one is taken or invalid. */
export function bindHotkeys(bindings: Binding[]): string | null {
  globalShortcut.unregisterAll();
  for (const { accelerator, run } of bindings) {
    let registered = false;
    try {
      registered = globalShortcut.register(accelerator, run);
    } catch {
      // Electron throws when the accelerator is malformed.
    }
    if (!registered) return `${accelerator} is not available. Another app may be using it.`;
  }
  return null;
}
