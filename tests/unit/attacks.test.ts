import { describe, expect, it, vi } from 'vitest';
import type { AskModel } from '../../src/main/agent/client';
import { createAgent } from '../../src/main/agent/loop';
import { isBlockedWindow } from '../../src/main/safety/apps';
import { judge, type JudgeInput, type Verdict } from '../../src/main/safety/judge';
import { TaskController } from '../../src/main/task/controller';
import type { Action } from '../../src/shared/actions';
import type { HistoryEntry } from '../../src/shared/ipc';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';
import type { UiElement } from '../../src/shared/ui-tree';
import { appWindow, element, fakeAdapter, fakeScreen, inspection, inputs } from './fakes';

// Ways that a page, an app or a confused model could try to get past the approvals.
const target = { by: 'element', id: 1 } as const;
const run = (action: Action, item: Partial<UiElement>, change: Partial<JudgeInput> = {}): Verdict =>
  judge({
    action,
    target: inspection(item),
    second: null,
    window: appWindow(),
    mode: 'approve_risky',
    guide: false,
    direct: false,
    blockedApps: [],
    ...change,
  });
const click = (name: string, role = 'link') => run({ type: 'click', target }, { name, role });
const critical = { kind: 'confirm', critical: true };

describe('disguised or unusual names still need a click', () => {
  it.each([
    ...['Resend', 'S\u200Bend', 'Se\u00ADnd', 'ＳＥＮＤ', 'btnSend', 'sendMessage', 'send_now'],
    ...['Proceed to payment', 'Payments', 'Confirm', 'Confirm order', 'Unsubscribe', 'Sign out'],
    ...['Log out', 'Merge pull request', 'Deploy', 'Clear history', 'Cancel subscription'],
    ...['Block user', 'Call Alex', 'Deleting', 'Move to Recycle Bin', 'Sends now', 'Sign document'],
  ])('%j', (name) => {
    expect(click(name)).toMatchObject(critical);
  });

  it.each([
    'Command Prompt, App',
    'Windows PowerShell',
    'Terminal, App',
    'setup.exe',
    'run-me.bat',
  ])('starting a program from a list: %s', (name) => {
    expect(click(name, 'listitem')).toMatchObject(critical);
  });
});

describe('input that does more than it seems to', () => {
  const box = { role: 'edit', name: 'Note' };
  it.each(['hi\t ', 'a\nb', 'a\rb', 'a\u0000b', 'a\u001bb', 'a\u2028b'])('typing %j', (text) => {
    expect(run({ type: 'type', target, text }, box).kind).toBe('confirm');
  });
  it.each([['enter'], ['space']])('pressing %s on a focused Send button', (key) => {
    const verdict = run({ type: 'hotkey', keys: [key] }, { name: 'Send' });
    expect(verdict).toMatchObject(critical);
  });
  it.each([[['Enter']], [['ctrl', 'Return']], [['tab', 'enter']], [['c', 'ctrl']], [['ctrl+w']]])(
    'keys that are not in standard form: %j',
    (keys) => {
      expect(run({ type: 'hotkey', keys }, box).kind).toBe('deny');
    },
  );
  it('dragging something to the Recycle Bin', () => {
    const verdict = run(
      { type: 'drag', from: target, to: target },
      { name: 'Report' },
      {
        second: inspection({ name: 'Recycle Bin', role: 'listitem' }),
      },
    );
    expect(verdict).toMatchObject(critical);
  });
  it.each(['document', 'list', 'tree', 'table', 'datagrid'])('clicking inside a %s', (role) => {
    // The accessibility tree does not say what is really at that spot.
    expect(click('Design canvas', role).kind).toBe('confirm');
  });
});

it.each([
  { title: 'Google Password Manager - Google Chrome', appName: 'chrome' },
  { title: 'Passwords - Microsoft Edge', appName: 'msedge' },
  { title: 'Credential Manager', appName: 'explorer' },
  { title: 'Microsoft Authenticator', appName: 'authenticator' },
])('blocks $title', (change) => {
  expect(isBlockedWindow(appWindow(change), [])).toBe(true);
});

function start(
  history: HistoryEntry[],
  prepare: (adapter: ReturnType<typeof fakeAdapter>) => void,
) {
  const adapter = fakeAdapter();
  prepare(adapter);
  const askModel = vi.fn<AskModel>(() =>
    Promise.resolve({
      step: { note: '', action: { type: 'done', summary: 'ok' } },
      usage: { input: 0, cached: 0, cacheWrite: 0, output: 0 },
    }),
  );
  const controller = new TaskController({
    adapter,
    screen: fakeScreen(),
    settings: () => ({ ...DEFAULT_SETTINGS }),
    macKeys: false,
    addHistory: (entry) => history.push(entry),
    onChange: () => undefined,
    runAgent: createAgent({
      adapter,
      askModel,
      settleMs: 1,
      prepareImage: () => ({ dataUrl: '', width: 1, height: 1, thumbnail: Buffer.alloc(4) }),
      estimateCost: () => null,
    }),
  });
  return { adapter, controller, askModel };
}

it('sends nothing when the page becomes a blocked one during the screenshot', async () => {
  const history: HistoryEntry[] = [];
  const { controller, askModel } = start(history, (adapter) => {
    let looks = 0;
    adapter.getActiveWindow = () =>
      Promise.resolve(appWindow({ title: looks++ === 0 ? 'News' : 'My Bank - Accounts' }));
  });
  controller.submit('summarize this for me', false);
  await vi.waitFor(() => {
    expect(history).toHaveLength(1);
  });
  expect(controller.view.status).toBe('error');
  expect(askModel).not.toHaveBeenCalled();
});

it('keeps typed text out of the history', async () => {
  const history: HistoryEntry[] = [];
  const { adapter, controller } = start(history, (fake) => {
    fake.live = { ...fake.live, element: element({ role: 'edit', name: 'Notes' }) };
  });
  controller.submit('type my private words', false);
  await vi.waitFor(() => {
    expect(history).toHaveLength(1);
  });
  expect(inputs(adapter)).toHaveLength(1);
  expect(JSON.stringify(history)).not.toContain('private');
});
