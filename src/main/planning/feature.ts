import { z } from 'zod';
import { REPEATS } from '../../shared/assistant';
import { OK, outcomeOf } from '../assistant/feature';
import { tool } from '../tools/tool';
import type { Handlers } from '../ui/ipc';
import { clockOf, Planner, type PlannerOptions } from './planner';

const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minutes = z.number().min(0.01).max(1440);
const none = z.strictObject({});

const when = (at: string) =>
  new Date(at).toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric' }) +
  `, ${clockOf(at)}`;
const count = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`;
const length = (value: number) =>
  value < 1 ? count(Math.round(value * 60), 'second') : count(Number(value.toFixed(1)), 'minute');

/** Finds the one item that a title means, or explains why it cannot. */
function findOne<T>(items: T[], wanted: string, nameOf: (item: T) => string): T {
  const text = wanted.toLowerCase();
  const exact = items.filter((item) => nameOf(item).toLowerCase() === text);
  const found = exact.length
    ? exact
    : items.filter((item) => nameOf(item).toLowerCase().includes(text));
  const [first] = found;
  if (!first) throw new Error(`Nothing is called "${wanted}".`);
  if (found.length > 1) throw new Error(`${found.length} items match "${wanted}". Be more exact.`);
  return first;
}

export function createPlanning(options: PlannerOptions) {
  const planner = new Planner(options);
  const open = () => planner.view.tasks.filter((task) => !task.doneAt);

  const tools = [
    tool({
      name: 'task_add',
      description: 'Add a task to the user’s to-do list. `due` is a date or null.',
      input: z.strictObject({ title: z.string().min(1).max(300), due: localDate.nullable() }),
      risk: 'write',
      routine: true,
      card: ({ title, due }) => ({
        title: `Add "${title}" to your list${due ? `, due ${due}` : ''}`,
      }),
      run: ({ title, due }) => {
        planner.saveTask({ id: null, title, due });
        return Promise.resolve(`Done. Added "${title}" to your list.`);
      },
    }),
    tool({
      name: 'task_list',
      description: 'List open tasks with their due dates.',
      input: none,
      risk: 'read',
      card: () => ({ title: 'Read your tasks' }),
      run: () =>
        Promise.resolve(
          open()
            .map((task) => `${task.title}${task.due ? ` (due ${task.due})` : ''}`)
            .join('\n') || 'There are no open tasks.',
        ),
    }),
    tool({
      name: 'task_complete',
      description: 'Mark one task as done, by its title.',
      input: z.strictObject({ title: z.string().min(1).max(300) }),
      risk: 'write',
      card: ({ title }) => ({
        title: `Mark "${findOne(open(), title, (task) => task.title).title}" as done`,
      }),
      run: ({ title }) => {
        const task = findOne(open(), title, (item) => item.title);
        planner.toggleTask(task.id);
        return Promise.resolve(`Done. "${task.title}" is finished.`);
      },
    }),
    tool({
      name: 'note_add',
      description: 'Save a note for the user.',
      input: z.strictObject({ text: z.string().min(1).max(5000) }),
      risk: 'write',
      card: ({ text }) => ({ title: 'Save a note', detail: text }),
      run: ({ text }) => {
        planner.saveNote({ id: null, text });
        return Promise.resolve('Done. The note is saved.');
      },
    }),
    tool({
      name: 'note_search',
      description: 'Search the user’s notes. An empty query returns the newest ones.',
      input: z.strictObject({ query: z.string().max(200) }),
      risk: 'read',
      // Notes can hold text that was copied from somewhere else.
      untrusted: true,
      card: ({ query }) => ({ title: query ? `Search notes for "${query}"` : 'Read your notes' }),
      run: ({ query }) =>
        Promise.resolve(
          planner.view.notes
            .filter((note) => note.text.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 20)
            .map((note) => `- ${note.text}`)
            .join('\n') || 'No notes match.',
        ),
    }),
    tool({
      name: 'reminder_add',
      description: 'Remind the user at a local time.',
      input: z.strictObject({
        text: z.string().min(1).max(300),
        at: localTime,
        repeat: z.enum(REPEATS),
      }),
      risk: 'write',
      card: ({ text, at, repeat }) => ({
        title: `Remind you: "${text}"`,
        detail: `${when(at)}${repeat === 'none' ? '' : `, ${repeat}`}`,
      }),
      run: (input) => {
        const saved = planner.addReminder(input);
        return Promise.resolve(`Done. Link will remind you on ${when(saved.at)}.`);
      },
    }),
    tool({
      name: 'reminder_list',
      description: 'List coming reminders.',
      input: none,
      risk: 'read',
      card: () => ({ title: 'Read your reminders' }),
      run: () =>
        Promise.resolve(
          planner.view.reminders
            .filter((item) => !item.firedAt)
            .map((item) => `${when(item.at)}: ${item.text} (${item.repeat})`)
            .join('\n') || 'There are no reminders.',
        ),
    }),
    tool({
      name: 'reminder_cancel',
      description: 'Cancel one reminder, by its text.',
      input: z.strictObject({ text: z.string().min(1).max(300) }),
      risk: 'critical',
      reason: 'This deletes a reminder.',
      card: ({ text }) => ({
        title: `Cancel the reminder "${findOne(planner.view.reminders, text, (item) => item.text).text}"`,
      }),
      run: ({ text }) => {
        planner.remove('reminder', findOne(planner.view.reminders, text, (item) => item.text).id);
        return Promise.resolve('Done. The reminder is cancelled.');
      },
    }),
    tool({
      name: 'timer_start',
      description: 'Start a countdown timer.',
      input: z.strictObject({ label: z.string().min(1).max(100), minutes }),
      risk: 'write',
      routine: true,
      card: (input) => ({ title: `Start a timer for ${length(input.minutes)}` }),
      run: (input) => {
        planner.startTimer({ ...input, kind: 'timer', breakMinutes: 0 });
        return Promise.resolve(`Done. The timer runs for ${length(input.minutes)}.`);
      },
    }),
    tool({
      name: 'focus_start',
      description: 'Start a focus session, followed by a break.',
      input: z.strictObject({ minutes, breakMinutes: z.number().min(0).max(60) }),
      risk: 'write',
      routine: true,
      card: (input) => ({ title: `Start a focus session for ${length(input.minutes)}` }),
      run: (input) => {
        planner.startTimer({ ...input, label: 'Focus', kind: 'focus' });
        return Promise.resolve(`Done. Focus for ${length(input.minutes)}.`);
      },
    }),
  ];

  const handlers = {
    'plan:task': (item) => outcomeOf(() => planner.saveTask(item)),
    'plan:toggle': (id) =>
      outcomeOf(() => {
        planner.toggleTask(id);
      }),
    'plan:note': (item) => outcomeOf(() => planner.saveNote(item)),
    'plan:remind': (item) => outcomeOf(() => planner.addReminder(item)),
    'plan:snooze': (id) =>
      outcomeOf(() => {
        planner.snooze(id);
      }),
    'plan:timer': (item) => outcomeOf(() => planner.startTimer(item)),
    'plan:remove': ({ kind, id }) => {
      planner.remove(kind, id);
      return OK;
    },
    'plan:brief': (id) => outcomeOf(() => planner.prepareBrief(id)),
  } satisfies Partial<Handlers>;

  return { planner, tools, handlers };
}
