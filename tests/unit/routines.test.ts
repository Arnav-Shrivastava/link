import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRoutines, toolFor } from '../../src/main/routines/routines';
import { tool } from '../../src/main/tools/tool';
import { routineStepSchema, type RoutineStep } from '../../src/shared/routines';
import type { ToolRunner } from '../../src/main/tools/runner';
import { TaskController } from '../../src/main/task/controller';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';
import { fakeAdapter, fakeScreen } from './fakes';
import { memoryStore, setupAssistant } from './assistant-fakes';
import { pickVoice, shouldSpeak, speakable } from '../../src/renderer/src/pill/spoken-text';
import { IDLE_TASK } from '../../src/shared/task';

function setup(steps: RoutineStep[], mode: 'approve_all' | 'guide_only' = 'approve_all') {
  const ran: string[] = [];
  const fake = (name: string, risk: 'write' | 'critical', routine = true) =>
    tool({
      name,
      description: name,
      input: z.looseObject({}),
      risk,
      routine,
      card: () => ({ title: name }),
      run: () => {
        ran.push(name);
        return Promise.resolve('Done.');
      },
    });
  let runner: ToolRunner | null = null;
  const routines = createRoutines(
    memoryStore(),
    () => runner as ToolRunner,
    () => undefined,
  );
  const made = setupAssistant({
    tools: [fake('focus_start', 'write'), fake('home_control', 'critical')],
    settings: { mode },
    moves: [],
    localCommand: routines.command,
  });
  runner = made.runner;
  void routines.handlers['routine:save']({ id: null, name: 'Study mode', steps });
  return { ...made, routines, ran };
}
const FOCUS: RoutineStep = { kind: 'focus', minutes: 25, breakMinutes: 5 };
const LOCK: RoutineStep = { kind: 'home', entity: 'lock.front', action: 'unlock' };

describe('routines', () => {
  it.each(['start study mode', 'Study mode', 'Run my study mode.', 'please start study mode'])(
    'run when the user says %j',
    async (text) => {
      const { controller, reach, ran, adapter } = setup([
        { kind: 'open_app', name: 'Notepad' },
        FOCUS,
      ]);
      controller.submit(text, false);
      await reach('done');
      expect(controller.view.message).toBe('Study mode is ready.');
      expect(ran).toEqual(['focus_start']);
      expect(adapter.calls.join()).toContain('launchApp');
    },
  );

  it('still ask for a critical step, and carry on after a problem', async () => {
    const { controller, reach, decide, ran } = setup([
      LOCK,
      { kind: 'music', query: 'focus' },
      FOCUS,
    ]);
    controller.submit('start study mode', false);
    await reach('approval');
    expect(ran).toEqual([]);
    decide('skip');
    await reach('done');
    expect(ran).toEqual(['focus_start']);
    expect(controller.view.message).toMatch(/^1 of 3 steps worked\./);
  });

  it('change nothing in guide mode', async () => {
    const { controller, reach, ran } = setup([FOCUS], 'guide_only');
    controller.submit('start study mode', false);
    await reach('done');
    expect(ran).toEqual([]);
  });

  it('leave other requests alone', () => {
    const { routines } = setup([FOCUS]);
    expect(routines.command('start notepad')).toBeNull();
    expect(routines.command('what is study mode')).toBeNull();
  });

  it('cannot hold two routines with one name', async () => {
    const { routines } = setup([FOCUS]);
    const again = { id: null, name: 'study MODE', steps: [FOCUS] };
    expect((await routines.handlers['routine:save'](again)).ok).toBe(false);
  });

  it('have a tool for every kind of step but opening an app', () => {
    const kinds = routineStepSchema.options.map((option) => option.shape.kind.value);
    expect(kinds).toContain('home');
    expect(toolFor({ kind: 'open_app', name: 'x' })).toBeNull();
    expect(toolFor(LOCK)?.tool).toBe('home_control');
  });
});

describe('reading aloud', () => {
  it('reads words, not addresses or marks, and stops at a sentence', () => {
    expect(speakable('- **One** https://example.com/x\n- Two')).toBe('One a link. Two');
    const long = speakable('A sentence here. '.repeat(100));
    expect(long.length).toBeLessThan(950);
    expect(long).toMatch(/here\. The rest is on the screen\.$/);
  });

  it('speaks when asked by voice, and never an approval', () => {
    const task = { ...IDLE_TASK, status: 'done' as const, message: 'Hi' };
    expect(shouldSpeak(task, 'voice')).toBe(false);
    expect(shouldSpeak({ ...task, spoken: true }, 'voice')).toBe(true);
    expect(shouldSpeak(task, 'always')).toBe(true);
    expect(shouldSpeak({ ...task, spoken: true }, 'off')).toBe(false);
    expect(shouldSpeak({ ...task, status: 'approval' }, 'always')).toBe(false);
  });

  it('uses only voices on this computer', () => {
    const voice = (lang: string, localService: boolean) => ({ lang, localService, default: false });
    expect(pickVoice([voice('en-US', false)], 'en-US')).toBeNull();
    expect(pickVoice([voice('en-US', false), voice('en-GB', true)], 'en-US')?.lang).toBe('en-GB');
  });

  it('lets Esc silence an answer in any app, without closing Link', () => {
    const onQuiet = vi.fn();
    const adapter = fakeAdapter();
    const screen = fakeScreen();
    const controller = new TaskController({
      adapter,
      screen,
      settings: () => DEFAULT_SETTINGS,
      macKeys: false,
      addHistory: () => undefined,
      onChange: () => undefined,
      runAgent: null,
      onQuiet,
    });
    const hide = vi.spyOn(screen, 'hidePill');
    controller.setSpeaking(true);
    expect(adapter.calls.at(-1)).toContain('escape');
    adapter.interrupt('escape');
    expect(onQuiet).toHaveBeenCalledOnce();
    expect(hide).not.toHaveBeenCalled();
    expect(adapter.calls.at(-1)).toContain('off');
  });
});
