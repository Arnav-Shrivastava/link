import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HelperAdapter } from '../../src/main/platform/helper-adapter';
import type { Snapshot, UiElement, WindowInfo } from '../../src/shared/ui-tree';
import { Fixture, userInput } from './fixture';

// Drives the real helper against a real window. It moves the mouse, so leave the PC alone.
const create = (owner: number) =>
  new HelperAdapter({
    command: 'native/dist/link-helper.exe',
    args: ['--owner', String(owner)],
    microphone: () => 'not_required',
    openPermission: () => Promise.resolve(),
  });

// CI runners are administrators, so there the helper must refuse this same window.
const probe = create(process.pid);
const elevated = await probe.isElevated();
probe.dispose();

let fixture: Fixture;
let adapter: HelperAdapter;
let window: WindowInfo;
let tree: Snapshot;

const find = (name: string): UiElement => {
  const found = tree.elements.find((item) => item.name === name);
  if (!found) throw new Error(`No element called ${name}`);
  return found;
};
const middle = ({ bounds }: UiElement) => ({
  x: Math.round(bounds.x + bounds.width / 2),
  y: Math.round(bounds.y + bounds.height / 2),
});

beforeAll(async () => {
  fixture = await Fixture.open();
  adapter = create(process.pid);
  const found = (await adapter.listWindows()).find((item) => item.title === 'Link test window');
  if (!found) throw new Error('The test window is not listed');
  window = found;
  if (elevated) return;
  await adapter.focusWindow(window.handle);
  tree = await adapter.readUiTree(window.handle);
}, 30_000);
afterAll(async () => {
  await adapter.watch('off').catch(() => undefined);
  adapter.dispose();
  fixture.close();
});

describe.runIf(elevated)('an administrator window', () => {
  it('is reported as elevated and refused', async () => {
    expect(window.elevated).toBe(true);
    await adapter.watch('escape');
    const refused = { code: 'blocked_elevated_window' };
    const { handle, bounds } = window;
    const point = { x: bounds.x + 80, y: bounds.y + 155 };
    await expect(adapter.focusWindow(handle)).rejects.toMatchObject(refused);
    await expect(adapter.click(handle, point, 'left', 1)).rejects.toMatchObject(refused);
    expect(fixture.lines.some((line) => line.startsWith('clicked:'))).toBe(false);
  });
});

describe.skipIf(elevated)('reading', () => {
  it('describes the window and its elements', async () => {
    expect((await adapter.getActiveWindow())?.handle).toBe(window.handle);
    expect(window.elevated).toBe(false);
    expect(find('Notes')).toMatchObject({ role: 'edit', isPassword: false });
    expect(find('Secret')).toMatchObject({ role: 'edit', isPassword: true, value: null });
    expect(find('Send')).toMatchObject({ role: 'button', enabled: true });
  });

  it('captures the window at full size', async () => {
    const shot = await adapter.captureWindow(window.handle);
    expect(shot.png.toString('latin1', 1, 4)).toBe('PNG');
    expect(shot.png.readUInt32BE(16)).toBe(shot.bounds.width);
    expect(shot.png.readUInt32BE(20)).toBe(shot.bounds.height);
  });
});

describe('apps', () => {
  it('lists installed apps', async () => {
    expect((await adapter.listApps()).map((app) => app.name)).toContain('Notepad');
  });

  it('starts only apps that the Start menu lists', async () => {
    await expect(adapter.launchApp('C:\\Windows\\System32\\cmd.exe')).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe.skipIf(elevated)('acting', () => {
  it('refuses all input while nobody is watching for Esc', async () => {
    await adapter.watch('off');
    await expect(
      adapter.click(window.handle, middle(find('Back')), 'left', 1),
    ).rejects.toMatchObject({ code: 'interrupted' });
  });

  it('clicks, types and scrolls', async () => {
    await adapter.watch('escape');
    await adapter.click(window.handle, middle(find('Back')), 'left', 1);
    await fixture.expect('clicked:Back');
    await adapter.click(window.handle, middle(find('Notes')), 'left', 1);
    await adapter.typeText(window.handle, 'Héllo, wörld 123');
    await fixture.expect('notes:Héllo, wörld 123');
    await adapter.pressKeys(window.handle, ['home']);
    await adapter.pressKeys(window.handle, ['shift', 'end']);
    await adapter.pressKeys(window.handle, ['delete']);
    await fixture.expect('notes:');
    await adapter.scroll(window.handle, middle(find('Rows')), 0, 5);
    await expect.poll(() => fixture.lines.some((line) => line.startsWith('top:'))).toBe(true);
  });

  it('never types into a password field', async () => {
    await adapter.watch('escape');
    await adapter.click(window.handle, middle(find('Secret')), 'left', 1);
    const refused = { code: 'blocked_password_field' };
    await expect(adapter.typeText(window.handle, 'x')).rejects.toMatchObject(refused);
    await expect(adapter.pressKeys(window.handle, ['ctrl', 'v'])).rejects.toMatchObject(refused);
    expect(fixture.lines.some((line) => line.startsWith('secret:'))).toBe(false);
    expect((await adapter.inspect({ by: 'focus' })).element?.isPassword).toBe(true);
  });

  it('refuses a point outside the expected window', async () => {
    await adapter.watch('escape');
    const outside = { x: window.bounds.x + window.bounds.width + 60, y: window.bounds.y + 60 };
    await expect(adapter.click(window.handle, outside, 'left', 1)).rejects.toMatchObject({
      name: 'HelperError',
    });
  });

  it('refuses to act on windows that belong to Link', async () => {
    const own = create(window.processId);
    await own.watch('escape');
    await expect(own.click(window.handle, middle(find('Send')), 'left', 1)).rejects.toMatchObject({
      code: 'blocked_own_window',
    });
    expect((await own.listWindows()).some((item) => item.handle === window.handle)).toBe(false);
    own.dispose();
    expect(fixture.lines).not.toContain('clicked:Send');
  });
});

describe.skipIf(elevated)('interruptions', () => {
  it('Esc stops typing part way and locks input until it is armed again', async () => {
    const reasons: string[] = [];
    adapter.onInterrupt((reason) => reasons.push(reason));
    await adapter.watch('escape');
    await adapter.click(window.handle, middle(find('Notes')), 'left', 1);
    const typing = expect(adapter.typeText(window.handle, 'z'.repeat(1500))).rejects.toMatchObject({
      code: 'interrupted',
    });
    await fixture.expect('notes:zzz');
    userInput('-Keys 0x1B');
    await typing;
    expect(reasons).toContain('escape');
    await expect(adapter.pressKeys(window.handle, ['a'])).rejects.toMatchObject({
      code: 'interrupted',
    });
    await adapter.pressKeys(window.handle, ['a']).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 350));
    await adapter.watch('escape');
    await adapter.pressKeys(window.handle, ['home']);
  }, 20_000);

  it("notices the user's mouse but not its own", async () => {
    const reasons: string[] = [];
    adapter.onInterrupt((reason) => reasons.push(reason));
    await adapter.watch('full');
    await adapter.click(window.handle, middle(find('Back')), 'left', 1);
    await adapter.click(window.handle, middle(find('Notes')), 'left', 1);
    expect(reasons).toEqual([]);
    userInput('-Move 200');
    await expect.poll(() => reasons).toEqual(['mouse']);
    await expect(adapter.pressKeys(window.handle, ['home'])).rejects.toMatchObject({
      code: 'interrupted',
    });
  }, 20_000);
});
