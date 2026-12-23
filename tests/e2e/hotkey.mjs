// Windows only: presses the real global hotkey and checks that the pill hides and returns.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { launchLink, ONBOARDED } from './launch.mjs';

export function press(...keys) {
  const list = keys.map((key) => `0x${key.toString(16)}`).join(',');
  execFileSync('powershell.exe', [
    ...['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command'],
    `& tests/e2e/keys.ps1 -Keys ${list}`,
  ]);
}

const link = await launchLink({ settings: ONBOARDED });
const visible = () =>
  link.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().endsWith('/pill.html'))
      ?.isVisible(),
  );
const until = async (expected) => {
  for (let i = 0; i < 40 && (await visible()) !== expected; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(await visible(), expected);
};
try {
  const problem = await (
    await link.page('pill')
  ).evaluate(() => globalThis.link.request('settings:get').then((view) => view.hotkeyProblem));
  assert.equal(problem, null);
  await until(true);
  press(0x11, 0x20);
  await until(false);
  press(0x11, 0x20);
  await until(true);
  console.log('Hotkey test passed.');
} finally {
  await link.close();
}
