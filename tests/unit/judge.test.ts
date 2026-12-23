import { describe, expect, it } from 'vitest';
import { judge, type JudgeInput } from '../../src/main/safety/judge';
import type { Action } from '../../src/shared/actions';
import type { UiElement } from '../../src/shared/ui-tree';
import { appWindow, inspection } from './fakes';

const target = { by: 'element', id: 1 } as const;
const click: Action = { type: 'click', target };

const run = (change: Partial<JudgeInput> = {}) =>
  judge({
    action: click,
    target: inspection(),
    second: null,
    window: appWindow(),
    mode: 'approve_risky',
    guide: false,
    direct: false,
    blockedApps: [],
    ...change,
  });
const clickOn = (item: Partial<UiElement> | null) => run({ target: inspection(item) });

describe('approval modes', () => {
  it('asks about every action by default', () => {
    expect(run({ mode: 'approve_all' }).kind).toBe('confirm');
    expect(run({ mode: 'approve_all', action: scroll }).kind).toBe('confirm');
  });
  it('runs a safe command that the user gave directly', () => {
    expect(run({ mode: 'approve_all', action: scroll, direct: true }).kind).toBe('allow');
  });
  it('never acts in guide mode, however it was turned on', () => {
    expect(run({ mode: 'guide_only' }).kind).toBe('deny');
    expect(run({ guide: true }).kind).toBe('deny');
    expect(run({ guide: true, action: { type: 'point', target, label: 'Here' } }).kind).toBe(
      'allow',
    );
  });
});
const scroll: Action = { type: 'scroll', target: null, direction: 'down', amount: 3 };

describe('actions that always need a click to confirm', () => {
  it.each([
    ...['Send', 'Send message', 'Reply all', 'Post', 'Publish', 'Delete', 'Remove from list'],
    ...['Empty Recycle Bin', 'Pay now', 'Buy it now', 'Place order', 'Install', 'Allow', 'Accept'],
    ...['Run', 'Enviar', 'Löschen', 'Acheter', 'SEND'],
  ])('%s', (name) => {
    for (const role of ['button', 'link', 'menuitem', 'listitem']) {
      for (const mode of ['approve_all', 'approve_risky'] as const) {
        const verdict = run({ mode, direct: true, target: inspection({ name, role }) });

        expect(verdict).toMatchObject({ kind: 'confirm', critical: true });
      }
    }
  });

  it.each([['ctrl', 'enter'], ['delete'], ['shift', 'delete']])('the shortcut %s %s', (...keys) => {
    const verdict = run({ action: { type: 'hotkey', keys: keys.filter(Boolean) }, direct: true });
    expect(verdict).toMatchObject({ kind: 'confirm', critical: true });
  });

  it('anything typed or run in a terminal', () => {
    for (const appName of ['WindowsTerminal', 'cmd', 'powershell', 'Terminal']) {
      const window = appWindow({ appName });
      const box = inspection({ role: 'edit', name: 'x' }, window);
      const type: Action = { type: 'type', target: null, text: 'dir' };
      const enter: Action = { type: 'hotkey', keys: ['enter'] };
      for (const action of [type, enter]) {
        expect(run({ action, window, target: box, direct: true })).toMatchObject({
          critical: true,
        });
      }
    }
    const panel = inspection({ role: 'edit', name: 'Terminal 1, bash' });
    const type: Action = { type: 'type', target: null, text: 'dir' };
    expect(run({ action: type, target: panel })).toMatchObject({ critical: true });
    expect(
      run({ action: { type: 'open_app', name: 'Command Prompt' }, window: null }),
    ).toMatchObject({ critical: true });
  });
});

describe('unclear actions need approval', () => {
  it.each<[string, Partial<UiElement> | null]>([
    ['nothing at the point', null],
    ['no name', { name: '' }],
    ['an unknown button', { name: 'Proceed' }],
    ['a name in another script', { name: '送信', role: 'link' }],
    ['a switch', { name: 'Bluetooth', role: 'checkbox' }],
    ['a drawing area', { name: 'Canvas', role: 'custom' }],
  ])('%s', (_name, item) => {
    expect(clickOn(item)).toMatchObject({ kind: 'confirm' });
  });

  it('text with line breaks, and Enter', () => {
    const box = inspection({ role: 'edit', name: 'Message' });
    expect(run({ action: { type: 'type', target, text: 'a\nb' }, target: box }).kind).toBe(
      'confirm',
    );
    expect(run({ action: { type: 'hotkey', keys: ['enter'] }, target: box }).kind).toBe('confirm');
  });

  it('allows clear navigation', () => {
    expect(clickOn({ name: 'Back' }).kind).toBe('allow');
    expect(clickOn({ name: 'Inbox', role: 'treeitem' }).kind).toBe('allow');
    const box = inspection({ role: 'edit', name: 'Search box' });
    expect(run({ action: { type: 'type', target, text: 'cats' }, target: box }).kind).toBe('allow');
  });
});

describe('refusals', () => {
  it.each<[string, Partial<JudgeInput>]>([
    ['an administrator window', { window: appWindow({ elevated: true }) }],
    [
      'a target in an administrator window',
      { target: inspection({}, appWindow({ elevated: true })) },
    ],
    ['a password manager', { window: appWindow({ appName: 'Bitwarden' }) }],
    ['a banking site', { window: appWindow({ appName: 'chrome', title: 'My Bank - Accounts' }) }],
    ['an app the user blocked', { blockedApps: ['Note'] }],
    ['a covered target', { target: { ...inspection(), covered: true } }],
    [
      'another app on top of the target',
      { target: inspection({}, appWindow({ handle: '7', processId: 7 })) },
    ],
    ['no window', { window: null }],
    ['a blocked app by name', { action: { type: 'open_app', name: 'KeePass' }, window: null }],
  ])('%s', (_name, change) => {
    expect(run({ ...change, direct: true }).kind).toBe('deny');
  });

  it('typing or pasting into a password field', () => {
    const secret = inspection({ role: 'edit', isPassword: true });
    expect(run({ action: { type: 'type', target, text: 'x' }, target: secret }).kind).toBe('deny');
    expect(run({ action: { type: 'hotkey', keys: ['ctrl', 'v'] }, target: secret }).kind).toBe(
      'deny',
    );
  });
});
