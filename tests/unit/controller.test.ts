import { describe, expect, it, vi } from 'vitest';
import { TaskController, type RunAgent } from '../../src/main/task/controller';
import { DEFAULT_SETTINGS, type Settings } from '../../src/shared/settings';
import type { TaskView } from '../../src/shared/task';
import type { HistoryEntry } from '../../src/shared/ipc';
import { appWindow, fakeAdapter, fakeScreen, inputs, inspection } from './fakes';

function setup(options: { settings?: Partial<Settings>; runAgent?: RunAgent } = {}) {
  const adapter = fakeAdapter();
  const screen = fakeScreen();
  const history: HistoryEntry[] = [];
  const views: TaskView[] = [];
  const controller = new TaskController({
    adapter,
    screen,
    settings: () => ({ ...DEFAULT_SETTINGS, ...options.settings }),
    macKeys: false,
    addHistory: (entry) => history.push(entry),
    onChange: (view) => views.push(view),
    runAgent: options.runAgent ?? null,
  });
  const reach = (status: TaskView['status']) =>
    vi.waitFor(() => {
      expect(controller.view.status).toBe(status);
    });
  return { adapter, screen, history, views, controller, reach };
}

const clickOnce: RunAgent = async (task) => {
  const outcome = await task.act(
    { type: 'click', target: { by: 'element', id: 1 } },
    appWindow(),
    's1',
  );
  return outcome.state;
};

describe('direct commands', () => {
  it('scrolls at once, with Esc already active', async () => {
    const { adapter, controller, reach, history } = setup();
    controller.submit('scroll down', false);
    await reach('done');
    expect(inputs(adapter)).toEqual(['scroll "100" {"x":400,"y":300} 0 5']);
    const watch = adapter.calls.indexOf('watch "escape"');
    expect(watch).toBeGreaterThanOrEqual(0);
    expect(watch).toBeLessThan(adapter.calls.findIndex((call) => call.startsWith('scroll')));
    expect(history[0]).toMatchObject({ goal: 'scroll down', actions: ['Scroll down'] });
  });

  it('opens the matching app but refuses a password manager', async () => {
    const { adapter, controller, reach } = setup();
    controller.submit('open notepad', false);
    await reach('done');
    expect(inputs(adapter)).toEqual(['launchApp "np"']);
    controller.submit('open bitwarden', false);
    await reach('error');
    expect(inputs(adapter)).toHaveLength(1);
  });

  it('still asks before a risky direct command', async () => {
    const { adapter, controller, reach } = setup();
    controller.submit('press delete', false);
    await reach('approval');
    expect(controller.view.approval).toMatchObject({ title: 'Press Delete', critical: true });
    expect(inputs(adapter)).toEqual([]);
    controller.decide(controller.view.approval?.id ?? 0, 'approve');
    await reach('done');
    expect(inputs(adapter)).toEqual(['pressKeys "100" ["delete"]']);
  });

  it('does not keep typed text in the history', async () => {
    const { adapter, controller, reach, history } = setup();
    adapter.live = inspection({ role: 'edit', name: 'Body' });
    controller.submit('type my private words', false);
    await reach('done');
    expect(inputs(adapter)).toEqual(['typeText "100" "my private words"']);
    expect(history[0]?.actions).toEqual(['Type 16 characters into "Body"']);
  });
});

describe('approval', () => {
  it('acts only after approval of the current card', async () => {
    const { adapter, controller, reach } = setup({ runAgent: clickOnce });
    controller.submit('do it', false);
    await reach('approval');
    expect(controller.decide(9999, 'approve').ok).toBe(false);
    expect(inputs(adapter)).toEqual([]);
    controller.decide(controller.view.approval?.id ?? 0, 'approve');
    await reach('done');
    expect(inputs(adapter)).toEqual(['click "100" {"x":30,"y":20} "left" 1']);
  });

  it('does nothing when skipped', async () => {
    const { adapter, controller, reach } = setup({ runAgent: clickOnce });
    controller.submit('do it', false);
    await reach('approval');
    controller.decide(controller.view.approval?.id ?? 0, 'skip');
    await reach('done');
    expect(inputs(adapter)).toEqual([]);
  });

  it('does not act if the target changed while the card was open', async () => {
    const { adapter, controller, reach } = setup({ runAgent: clickOnce });
    controller.submit('do it', false);
    await reach('approval');
    adapter.live = inspection({ name: 'Delete account' });
    controller.decide(controller.view.approval?.id ?? 0, 'approve');
    await reach('done');
    expect(controller.view.message).toBe('failed');
    expect(inputs(adapter)).toEqual([]);
  });

  it('names the live target, not what the model says', async () => {
    const { adapter, controller, reach } = setup({ runAgent: clickOnce });
    adapter.live = inspection({ name: 'Send' });
    controller.submit('click the harmless button', false);
    await reach('approval');
    expect(controller.view.approval).toMatchObject({ title: 'Click "Send"', critical: true });
    controller.stop();
    await reach('stopped');
  });
});

describe('interruptions', () => {
  it('Esc stops while waiting, and a second Esc closes the pill', async () => {
    const { adapter, screen, controller, reach } = setup({ runAgent: clickOnce });
    controller.submit('do it', false);
    await reach('approval');
    adapter.interrupt('escape');
    // The pill reports the same key press.
    controller.escape();
    await reach('stopped');
    expect(screen.hidden).toBe(0);
    expect(inputs(adapter)).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    adapter.interrupt('escape');
    expect(screen.hidden).toBe(1);
  });

  it('mouse movement pauses until the user resumes', async () => {
    const resumed = vi.fn();
    const { adapter, controller, reach } = setup({
      runAgent: async ({ session }) => {
        adapterReady();
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (await session.checkpoint()) resumed();
        return 'ok';
      },
    });
    let adapterReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => {
      adapterReady = resolve;
    });
    controller.submit('do it', false);
    await ready;
    adapter.interrupt('mouse');
    await reach('paused');
    controller.resume();
    await reach('done');
    expect(resumed).toHaveBeenCalledOnce();
  });

  it('a new instruction drops the pending action', async () => {
    const seen: string[] = [];
    const { adapter, controller, reach } = setup({
      runAgent: async (task) => {
        const outcome = await clickOnce(task);
        seen.push(...task.session.takeAdditions());
        return outcome;
      },
    });
    controller.submit('do it', false);
    await reach('approval');
    controller.submit('use the other one instead', false);
    await reach('done');
    expect(seen).toEqual(['use the other one instead']);
    expect(inputs(adapter)).toEqual([]);
  });
});

it('guide mode never sends input', async () => {
  const { adapter, controller, reach } = setup({
    settings: { mode: 'approve_risky' },
    runAgent: clickOnce,
  });
  controller.submit('show me how to go back', false);
  await reach('done');
  expect(controller.view).toMatchObject({ guide: true, message: 'failed' });
  expect(adapter.calls.filter((call) => !call.startsWith('watch'))).toEqual([]);
});

it('never focuses or inspects a blocked window', async () => {
  const adapter = fakeAdapter(appWindow({ title: 'Bitwarden Web Vault' }));
  const controller = new TaskController({
    adapter,
    screen: fakeScreen(),
    settings: () => DEFAULT_SETTINGS,
    macKeys: false,
    addHistory: () => undefined,
    onChange: () => undefined,
    runAgent: null,
  });
  controller.submit('scroll down', false);
  await vi.waitFor(() => {
    expect(controller.view.status).toBe('error');
  });
  expect(adapter.calls.filter((call) => !call.startsWith('watch'))).toEqual([]);
});
