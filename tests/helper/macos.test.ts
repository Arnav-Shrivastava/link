import { afterAll, describe, expect, it } from 'vitest';
import { HelperAdapter } from '../../src/main/platform/helper-adapter';

// CI has no Accessibility or Screen Recording permission, so this checks the protocol and the
// refusals. It does not show that clicking, typing or reading other apps works on a real Mac.
const adapter = new HelperAdapter({
  command: 'native/dist/link-helper',
  args: ['--owner', String(process.pid)],
  microphone: () => 'missing',
  openPermission: () => Promise.resolve(),
});
afterAll(() => {
  adapter.dispose();
});

describe('macOS helper', () => {
  it('answers in the shared format', async () => {
    expect(await adapter.isElevated()).toBe(false);
    const permissions = await adapter.getPermissions();
    expect(['granted', 'missing']).toContain(permissions.accessibility);
    expect(Array.isArray(await adapter.listWindows())).toBe(true);
    expect((await adapter.listApps()).map((app) => app.name)).toContain('Safari');
  });

  it('starts only listed apps', async () => {
    await expect(adapter.launchApp('/bin/sh')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('refuses windows that do not exist', async () => {
    await expect(adapter.click('999999', { x: 1, y: 1 }, 'left', 1)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
