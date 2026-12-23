import { z } from 'zod';
import {
  REPEATS,
  type Brief,
  type Note,
  type PlanView,
  type Reminder,
  type Timer,
  type TodoItem,
} from '../../shared/assistant';
import { localDay } from '../core/spend';
import { newId, type Collection, type Store } from '../core/store';
import { nextRepeat } from './when';

const time = z.string();
const taskSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  due: z.string().nullable(),
  doneAt: time.nullable(),
  createdAt: time,
});
const noteSchema = z.strictObject({ id: z.string(), text: z.string(), savedAt: time });
const reminderSchema = z.strictObject({
  id: z.string(),
  text: z.string(),
  at: time,
  repeat: z.enum(REPEATS),
  firedAt: time.nullable(),
});
const timerSchema = z.strictObject({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['timer', 'focus', 'break']),
  minutes: z.number(),
  breakMinutes: z.number(),
  endsAt: time,
});
const briefSchema = z.strictObject({
  id: z.enum(['morning', 'evening']),
  at: time,
  sections: z.array(z.strictObject({ title: z.string(), lines: z.array(z.string()) })),
});
const focusSchema = z.strictObject({ id: z.string(), minutes: z.number() });

export interface Notice {
  title: string;
  body: string;
}

export interface PlannerOptions {
  store: Store;
  notify: (notice: Notice) => void;
  onChange: () => void;
  settings: () => { paused: boolean; morningBrief: string | null; eveningRecap: string | null };
  /** Today's events, if a calendar is connected. Read only. */
  agenda: () => Promise<string[]>;
  now?: () => Date;
}

const LATE_MS = 90_000;
const LONGEST_WAIT_MS = 30_000;
/** A brief that is this late is no longer worth showing. */
const BRIEF_WINDOW_MS = 5 * 3_600_000;

/** Tasks, notes, reminders and timers. Everything is on disk, so a restart loses nothing. */
export class Planner {
  readonly #tasks: Collection<TodoItem>;
  readonly #notes: Collection<Note>;
  readonly #reminders: Collection<Reminder>;
  readonly #timers: Collection<Timer>;
  readonly #briefs: Collection<Brief>;
  readonly #focus: Collection<{ id: string; minutes: number }>;
  readonly #now: () => Date;
  #timeout: NodeJS.Timeout | null = null;
  #briefing = false;
  #running = false;

  constructor(private readonly options: PlannerOptions) {
    const { store } = options;
    this.#tasks = store.collection('tasks', taskSchema);
    this.#notes = store.collection('notes', noteSchema);
    this.#reminders = store.collection('reminders', reminderSchema);
    this.#timers = store.collection('timers', timerSchema);
    this.#briefs = store.collection('briefs', briefSchema);
    this.#focus = store.collection('focus', focusSchema);
    this.#now = options.now ?? (() => new Date());
  }

  get view(): PlanView {
    return {
      tasks: this.#tasks.all().sort(byDue),
      notes: this.#notes.all().sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
      reminders: this.#reminders.all().sort((a, b) => a.at.localeCompare(b.at)),
      timers: this.#timers.all().sort((a, b) => a.endsAt.localeCompare(b.endsAt)),
      briefs: this.#briefs.all(),
      focusMinutesToday: this.#focus.get(localDay(this.#now()))?.minutes ?? 0,
    };
  }

  saveTask(item: { id: string | null; title: string; due: string | null }): TodoItem {
    const old = item.id ? this.#tasks.get(item.id) : null;
    const saved = this.#tasks.put({
      id: old?.id ?? newId(),
      title: item.title,
      due: item.due,
      doneAt: old?.doneAt ?? null,
      createdAt: old?.createdAt ?? this.#now().toISOString(),
    });
    this.#changed();
    return saved;
  }

  toggleTask(id: string): void {
    const item = this.#tasks.get(id);
    if (!item) return;
    this.#tasks.put({ ...item, doneAt: item.doneAt ? null : this.#now().toISOString() });
    this.#changed();
  }

  saveNote(item: { id: string | null; text: string }): Note {
    const saved = this.#notes.put({
      id: (item.id && this.#notes.get(item.id)?.id) || newId(),
      text: item.text,
      savedAt: this.#now().toISOString(),
    });
    this.#changed();
    return saved;
  }

  /** `at` is local time without a zone. */
  addReminder(item: { text: string; at: string; repeat: Reminder['repeat'] }): Reminder {
    const at = new Date(item.at);
    if (Number.isNaN(at.getTime())) throw new Error('That is not a real date.');
    // A minute of slack, because "now" moves while the user approves.
    if (at.getTime() < this.#now().getTime() - 60_000) throw new Error('That time has passed.');
    const saved = this.#reminders.put({
      id: newId(),
      text: item.text,
      at: at.toISOString(),
      repeat: item.repeat,
      firedAt: null,
    });
    this.#changed();
    return saved;
  }

  snooze(id: string): void {
    const item = this.#reminders.get(id);
    if (!item) return;
    const at = new Date(this.#now().getTime() + 10 * 60_000).toISOString();
    this.#reminders.put({ ...item, at, repeat: 'none', firedAt: null });
    this.#changed();
  }

  startTimer(item: Pick<Timer, 'label' | 'kind' | 'minutes' | 'breakMinutes'>): Timer {
    const saved = this.#timers.put({
      ...item,
      label: item.label || (item.kind === 'focus' ? 'Focus' : 'Timer'),
      id: newId(),
      endsAt: new Date(this.#now().getTime() + item.minutes * 60_000).toISOString(),
    });
    this.#changed();
    return saved;
  }

  remove(kind: 'task' | 'note' | 'reminder' | 'timer', id: string): void {
    const lists = {
      task: this.#tasks,
      note: this.#notes,
      reminder: this.#reminders,
      timer: this.#timers,
    };
    lists[kind].delete(id);
    this.#changed();
  }

  start(): void {
    this.#running = true;
    this.#changed();
  }

  stop(): void {
    this.#running = false;
    if (this.#timeout) clearTimeout(this.#timeout);
  }

  /** Shows whatever is due. While paused, due items wait and are shown on resume. */
  tick(): void {
    if (this.options.settings().paused) return;
    const now = this.#now();
    let changed = false;
    for (const item of this.#reminders.all()) {
      const at = new Date(item.at);
      if (item.firedAt || at > now) continue;
      const late = now.getTime() - at.getTime() > LATE_MS;
      this.options.notify({ title: late ? 'Missed reminder' : 'Reminder', body: item.text });
      const next = nextRepeat(at, item.repeat, now);
      this.#reminders.put(
        next ? { ...item, at: next.toISOString() } : { ...item, firedAt: now.toISOString() },
      );
      changed = true;
    }
    for (const item of this.#timers.all()) {
      if (new Date(item.endsAt) > now) continue;
      this.#timers.delete(item.id);
      this.#finishTimer(item, now);
      changed = true;
    }
    if (changed) this.options.onChange();
    void this.#dueBrief(now);
  }

  #finishTimer(item: Timer, now: Date): void {
    if (item.kind !== 'focus') {
      this.options.notify(
        item.kind === 'break'
          ? { title: 'Break over', body: 'Ready for the next round?' }
          : { title: 'Time is up', body: item.label },
      );
      return;
    }
    const day = localDay(now);
    this.#focus.put({ id: day, minutes: (this.#focus.get(day)?.minutes ?? 0) + item.minutes });
    const rest = item.breakMinutes > 0;
    this.options.notify({
      title: 'Focus session done',
      body: rest ? `Take ${item.breakMinutes} minutes off.` : 'Well done.',
    });
    // Do not start a break for a session that ended while Link was closed.
    if (rest && now.getTime() - new Date(item.endsAt).getTime() < LATE_MS) {
      this.#timers.put({
        id: newId(),
        label: 'Break',
        kind: 'break',
        minutes: item.breakMinutes,
        breakMinutes: 0,
        endsAt: new Date(now.getTime() + item.breakMinutes * 60_000).toISOString(),
      });
    }
  }

  async #dueBrief(now: Date): Promise<void> {
    const { morningBrief, eveningRecap } = this.options.settings();
    for (const [id, clock] of [
      ['morning', morningBrief],
      ['evening', eveningRecap],
    ] as const) {
      if (!clock || this.#briefing) continue;
      const [hours = 0, minutes = 0] = clock.split(':').map(Number);
      const due = new Date(now);
      due.setHours(hours, minutes, 0, 0);
      const last = this.#briefs.get(id);
      const wait = now.getTime() - due.getTime();
      if (wait < 0 || wait > BRIEF_WINDOW_MS || (last && new Date(last.at) >= due)) continue;
      const brief = await this.prepareBrief(id);
      const count = brief.sections.reduce((sum, section) => sum + section.lines.length, 0);
      this.options.notify({
        title: id === 'morning' ? 'Your morning brief' : 'Your day in review',
        body: count === 0 ? 'Nothing planned.' : brief.sections.map(summary).join(' '),
      });
    }
  }

  /** Written on this computer without the model, so it is free and cannot be steered by email. */
  async prepareBrief(id: Brief['id']): Promise<Brief> {
    this.#briefing = true;
    try {
      const now = this.#now();
      const today = localDay(now);
      const isToday = (at: string | null) => !!at && localDay(new Date(at)) === today;
      const { tasks, reminders, focusMinutesToday } = this.view;
      const open = tasks.filter((task) => !task.doneAt);
      const sections: Brief['sections'] = [];
      const add = (title: string, lines: string[]) => {
        if (lines.length) sections.push({ title, lines });
      };
      if (id === 'morning') {
        add('Events', await this.options.agenda());
        add('Overdue', titles(open.filter((task) => !!task.due && task.due < today)));
        add('Due today', titles(open.filter((task) => task.due === today)));
        add(
          'Reminders',
          reminders
            .filter((item) => !item.firedAt && isToday(item.at))
            .map((item) => `${clockOf(item.at)} ${item.text}`),
        );
        add('Also on your list', titles(open.filter((task) => !task.due).slice(0, 5)));
      } else {
        add('Done today', titles(tasks.filter((task) => isToday(task.doneAt))));
        add('Still open', titles(open.filter((task) => !!task.due && task.due <= today)));
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        add('Due tomorrow', titles(open.filter((task) => task.due === localDay(tomorrow))));
        if (focusMinutesToday > 0) add('Focus', [`${Math.round(focusMinutesToday)} minutes`]);
      }
      const brief = this.#briefs.put({ id, at: now.toISOString(), sections });
      this.options.onChange();
      return brief;
    } finally {
      this.#briefing = false;
    }
  }

  #changed(): void {
    this.options.onChange();
    this.#schedule();
  }

  /** Wakes for the next due item, and at least every 30 seconds in case the PC was asleep. */
  #schedule(): void {
    if (!this.#running) return;
    if (this.#timeout) clearTimeout(this.#timeout);
    const now = this.#now().getTime();
    const next = [
      ...this.#reminders.all().flatMap((item) => (item.firedAt ? [] : [item.at])),
      ...this.#timers.all().map((item) => item.endsAt),
    ].reduce((soonest, at) => Math.min(soonest, new Date(at).getTime() - now), LONGEST_WAIT_MS);
    this.#timeout = setTimeout(
      () => {
        this.tick();
        this.#schedule();
      },
      Math.max(250, next),
    );
  }
}

const byDue = (a: TodoItem, b: TodoItem) =>
  (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt.localeCompare(b.createdAt);
const titles = (tasks: TodoItem[]) => tasks.map((task) => task.title);
export const clockOf = (at: string) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const summary = ({ title, lines }: Brief['sections'][number]) => `${title}: ${lines.length}.`;
