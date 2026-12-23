import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { localIso, parseAssistantCommand } from '../../src/main/assistant/commands';
import { runDirect } from '../../src/main/assistant/direct';
import { Store } from '../../src/main/core/store';
import { createPlanning } from '../../src/main/planning/feature';
import { Planner, type Notice } from '../../src/main/planning/planner';
import { nextRepeat, parseMinutes, parseWhen } from '../../src/main/planning/when';
import { memoryStore, setupAssistant } from './assistant-fakes';

// A Wednesday.
const NOW = new Date(2026, 11, 23, 10, 0, 0);
const when = (text: string) => {
  const found = parseWhen(text, NOW);
  return found && `${localIso(found.at)} ${found.repeat}`;
};

describe('reading times', () => {
  it.each([
    ['in 10 minutes', '2026-12-23T10:10 none'],
    ['in half an hour', '2026-12-23T10:30 none'],
    ['in an hour', '2026-12-23T11:00 none'],
    ['in 2 days', '2026-12-25T10:00 none'],
    ['at 5pm', '2026-12-23T17:00 none'],
    ['at 5', '2026-12-23T17:00 none'],
    ['at 9:30 am', '2026-12-24T09:30 none'],
    ['at 17:45', '2026-12-23T17:45 none'],
    ['at noon', '2026-12-23T12:00 none'],
    ['tonight', '2026-12-23T20:00 none'],
    ['tomorrow', '2026-12-24T09:00 none'],
    ['tomorrow at 8', '2026-12-24T08:00 none'],
    ['on friday at 10', '2026-12-25T10:00 none'],
    ['wednesday at 9', '2026-12-30T09:00 none'],
    ['every day at 7am', '2026-12-24T07:00 daily'],
    ['every weekday at 9am', '2026-12-24T09:00 weekdays'],
    ['every monday at 8:15', '2026-12-28T08:15 weekly'],
  ])('%s', (text, expected) => {
    expect(when(text)).toBe(expected);
  });

  it.each(['soon', 'at 25', 'at 13pm', 'at', 'today at 8am', 'friday the thing', ''])(
    'does not guess: "%s"',
    (text) => {
      expect(when(text)).toBeNull();
    },
  );

  it('reads durations', () => {
    expect(parseMinutes('90 seconds')).toBe(1.5);
    expect(parseMinutes('twenty five minutes')).toBe(25);
    expect(parseMinutes('1.5 hours')).toBe(90);
    expect(parseMinutes('zero minutes')).toBeNull();
  });

  it('repeats at the same clock time and skips weekends', () => {
    const friday = new Date(2026, 11, 25, 9, 0);
    expect(localIso(nextRepeat(friday, 'weekdays', friday) ?? NOW)).toBe('2026-12-28T09:00');
    const longAgo = new Date(2026, 9, 1, 9, 0);
    expect(localIso(nextRepeat(longAgo, 'daily', NOW) ?? NOW)).toBe('2026-12-24T09:00');
    expect(nextRepeat(friday, 'none', NOW)).toBeNull();
  });
});

describe('local commands', () => {
  it.each([
    ['remind me to call Sam at 5', 'reminder_add', { text: 'Call Sam', at: '2026-12-23T17:00:00' }],
    ['Remind me in 10 minutes to stretch.', 'reminder_add', { text: 'Stretch' }],
    ['remind me to meet at the cafe tomorrow at 9', 'reminder_add', { text: 'Meet at the cafe' }],
    ['set a timer for 5 minutes', 'timer_start', { minutes: 5 }],
    ['10 minute timer', 'timer_start', { minutes: 10 }],
    ['add milk to my list', 'task_add', { title: 'Milk' }],
    ['add a task: file the report', 'task_add', { title: 'File the report' }],
    ['note: bring the folder', 'note_add', { text: 'Bring the folder' }],
    ['focus for 45 minutes', 'focus_start', { minutes: 45 }],
    ['remember that I like short replies', 'memory_save', { kind: 'preference' }],
    ['remember my manager is Priya', 'memory_save', { kind: 'person' }],
  ])('%s', (text, tool, input) => {
    expect(parseAssistantCommand(text, NOW)).toMatchObject({ tool, input });
  });

  it.each([
    'remind me about my childhood',
    'open notepad',
    'add up the March costs',
    'what time is it',
  ])('leaves "%s" to the model', (text) => {
    expect(parseAssistantCommand(text, NOW)).toBeNull();
  });
});

describe('Planner', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'link-plan-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const settings = { paused: false, morningBrief: null as string | null, eveningRecap: null };

  function open(store: Store, clock: { now: Date }, current = settings) {
    const notices: Notice[] = [];
    const planner = new Planner({
      store,
      notify: (notice) => notices.push(notice),
      onChange: () => undefined,
      settings: () => current,
      agenda: () => Promise.resolve(['10:00 Stand-up']),
      now: () => clock.now,
    });
    return { planner, notices };
  }

  it('shows a reminder after a restart, once', () => {
    const path = join(dir, 'link.db');
    const key = randomBytes(32);
    const clock = { now: NOW };
    const first = new Store(path, key);
    open(first, clock).planner.addReminder({
      text: 'Water the plants',
      at: '2026-12-23T10:30',
      repeat: 'none',
    });
    first.close();

    clock.now = new Date(2026, 11, 23, 14, 0);
    const second = new Store(path, key);
    const { planner, notices } = open(second, clock);
    planner.tick();
    planner.tick();
    expect(notices).toEqual([{ title: 'Missed reminder', body: 'Water the plants' }]);
    planner.snooze(planner.view.reminders[0]?.id ?? '');
    clock.now = new Date(2026, 11, 23, 14, 10, 1);
    planner.tick();
    expect(notices.at(-1)?.title).toBe('Reminder');
    second.close();
  });

  it('moves a repeating reminder on', () => {
    const clock = { now: NOW };
    const { planner, notices } = open(memoryStore(), clock);
    planner.addReminder({ text: 'Stretch', at: '2026-12-23T10:05', repeat: 'daily' });
    clock.now = new Date(2026, 11, 23, 10, 5, 1);
    planner.tick();
    expect(notices).toHaveLength(1);
    expect(localIso(new Date(planner.view.reminders[0]?.at ?? ''))).toBe('2026-12-24T10:05');
  });

  it('holds everything while paused', () => {
    const clock = { now: NOW };
    const current = { ...settings, paused: true };
    const { planner, notices } = open(memoryStore(), clock, current);
    planner.startTimer({ label: 'Tea', kind: 'timer', minutes: 1, breakMinutes: 0 });
    clock.now = new Date(2026, 11, 23, 11, 0);
    planner.tick();
    expect(notices).toEqual([]);
    current.paused = false;
    planner.tick();
    expect(notices).toEqual([{ title: 'Time is up', body: 'Tea' }]);
  });

  it('counts focus time and starts the break', () => {
    const clock = { now: NOW };
    const { planner } = open(memoryStore(), clock);
    planner.startTimer({ label: '', kind: 'focus', minutes: 25, breakMinutes: 5 });
    clock.now = new Date(2026, 11, 23, 10, 25, 1);
    planner.tick();
    expect(planner.view.focusMinutesToday).toBe(25);
    expect(planner.view.timers).toMatchObject([{ kind: 'break', minutes: 5 }]);
  });

  it('shows the morning brief once a day', async () => {
    const clock = { now: NOW };
    const current = { ...settings, morningBrief: '08:30' };
    const { planner, notices } = open(memoryStore(), clock, current);
    planner.saveTask({ id: null, title: 'File the report', due: '2026-12-23' });
    planner.saveTask({ id: null, title: 'Old thing', due: '2026-12-20' });
    planner.tick();
    await expect.poll(() => notices.length).toBe(1);
    expect(planner.view.briefs[0]?.sections).toEqual([
      { title: 'Events', lines: ['10:00 Stand-up'] },
      { title: 'Overdue', lines: ['Old thing'] },
      { title: 'Due today', lines: ['File the report'] },
    ]);
    planner.tick();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(notices).toHaveLength(1);
  });
});

describe('planning tools', () => {
  const planning = () =>
    createPlanning({
      store: memoryStore(),
      notify: () => undefined,
      onChange: () => undefined,
      settings: () => ({ paused: false, morningBrief: null, eveningRecap: null }),
      agenda: () => Promise.resolve([]),
    });

  it('run at once when the user names them, and ask when the model does', async () => {
    const { tools, planner } = planning();
    const setup = setupAssistant({
      tools,
      moves: [{ call: 'task_add', input: { title: 'Bread', due: null } }, { say: 'ok' }],
      localCommand: (text) => {
        const call = parseAssistantCommand(text, NOW);
        return call && runDirect(setup.runner, call);
      },
    });
    setup.controller.submit('add milk to my list', false);
    await setup.reach('done');
    expect(planner.view.tasks.map((task) => task.title)).toEqual(['Milk']);
    setup.controller.submit('we have run out of bread', false);
    await setup.reach('approval');
    expect(planner.view.tasks).toHaveLength(1);
    setup.decide('approve');
    await setup.reach('done');
    expect(planner.view.tasks).toHaveLength(2);
  });

  it('refuses a time in the past', () => {
    const { planner } = planning();
    expect(() =>
      planner.addReminder({ text: 'x', at: '2020-01-01T09:00', repeat: 'none' }),
    ).toThrow(/passed/);
  });
});
