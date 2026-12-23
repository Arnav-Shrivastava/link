import { useEffect, useState } from 'react';
import type { PlanView, Reminder, Timer, TodoItem } from '../../../shared/assistant';
import { REPEATS } from '../../../shared/assistant';
import { fieldStyle } from '../settings/fields';
import { Button } from '../ui/button';
import { DeleteButton, Empty, IconButton, Panel, Rows } from '../ui/card';
import { link } from '../ui/link';
import { attempt, useHome } from './store';

const pad = (value: number) => String(value).padStart(2, '0');
const dayOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const clock = (at: string) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Re-renders often enough for countdowns, and only while there is one. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(
      () => {
        setNow(Date.now());
      },
      active ? 1000 : 30_000,
    );
    return () => {
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

export function Home() {
  const plan = useHome((state) => state.view?.plan);
  const now = useNow((plan?.timers.length ?? 0) > 0);
  if (!plan) return null;
  const today = new Date(now);
  const greeting =
    today.getHours() < 12
      ? 'Good morning'
      : today.getHours() < 18
        ? 'Good afternoon'
        : 'Good evening';

  return (
    <div>
      <header className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight">{greeting}</h1>
        <p className="mt-1 text-sm text-muted">
          {today.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
          {plan.focusMinutesToday > 0 &&
            `. ${Math.round(plan.focusMinutesToday)} minutes of focus so far`}
        </p>
      </header>
      <div className="grid gap-x-8 gap-y-8 min-[1080px]:grid-cols-2">
        <Tasks tasks={plan.tasks} today={dayOf(today)} />
        <div className="space-y-8">
          <Timers timers={plan.timers} now={now} />
          <Reminders reminders={plan.reminders} today={dayOf(today)} />
        </div>
        <Briefs plan={plan} />
        <Notes plan={plan} />
      </div>
    </div>
  );
}

function Tasks({ tasks, today }: { tasks: TodoItem[]; today: string }) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const open = tasks.filter((task) => !task.doneAt);
  const done = tasks.filter((task) => task.doneAt && dayOf(new Date(task.doneAt)) === today);
  const label = (task: TodoItem) =>
    !task.due
      ? null
      : task.due < today
        ? `Overdue, ${task.due}`
        : task.due === today
          ? 'Today'
          : task.due;

  return (
    <Panel title="Tasks">
      <form
        className="mb-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) return;
          void attempt(link.request('plan:task', { id: null, title, due: due || null })).then(
            (saved) => {
              if (saved) setTitle('');
            },
          );
        }}
      >
        <input
          aria-label="New task"
          placeholder="Add a task"
          value={title}
          maxLength={300}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
          className={`${fieldStyle} min-w-0 flex-1`}
        />
        <input
          type="date"
          aria-label="Due date"
          value={due}
          onChange={(event) => {
            setDue(event.target.value);
          }}
          className={`${fieldStyle} w-36!`}
        />
        <Button type="submit" className="h-10">
          Add
        </Button>
      </form>
      {open.length + done.length === 0 ? (
        <Empty>Your list is empty. You can also say “add milk to my list”.</Empty>
      ) : (
        <Rows>
          {[...open, ...done].map((task) => (
            <li key={task.id} className="flex items-center gap-3 px-4 py-2">
              <input
                type="checkbox"
                aria-label={task.title}
                checked={!!task.doneAt}
                onChange={() => void attempt(link.request('plan:toggle', task.id))}
                className="size-4 accent-accent"
              />
              <span
                className={`min-w-0 flex-1 text-sm break-words ${task.doneAt ? 'text-muted line-through' : ''}`}
              >
                {task.title}
              </span>
              {!task.doneAt && label(task) && (
                <span
                  className={`text-xs whitespace-nowrap ${(task.due ?? '') < today ? 'text-warn' : 'text-muted'}`}
                >
                  {label(task)}
                </span>
              )}
              <DeleteButton
                label={`Delete ${task.title}`}
                onDelete={() =>
                  void attempt(link.request('plan:remove', { kind: 'task', id: task.id }))
                }
              />
            </li>
          ))}
        </Rows>
      )}
    </Panel>
  );
}

function Timers({ timers, now }: { timers: Timer[]; now: number }) {
  const start = (kind: 'timer' | 'focus', minutes: number) => () =>
    void attempt(
      link.request('plan:timer', {
        label: '',
        kind,
        minutes,
        breakMinutes: kind === 'focus' ? 5 : 0,
      }),
    );
  return (
    <Panel
      title="Timers"
      action={
        <div className="flex gap-2">
          <Button onClick={start('timer', 10)}>10 min</Button>
          <Button onClick={start('focus', 25)}>Focus 25</Button>
        </div>
      }
    >
      {timers.length === 0 ? (
        <Empty>No timers. Say “timer 5 minutes” or start one here.</Empty>
      ) : (
        <Rows>
          {timers.map((timer) => {
            const left = Math.max(0, Math.round((new Date(timer.endsAt).getTime() - now) / 1000));
            const hours = Math.floor(left / 3600);
            return (
              <li key={timer.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex-1 text-sm">{timer.label}</span>
                <span className="text-lg font-semibold tabular-nums">
                  {hours > 0 && `${hours}:`}
                  {pad(Math.floor((left % 3600) / 60))}:{pad(left % 60)}
                </span>
                <DeleteButton
                  label={`Cancel ${timer.label}`}
                  onDelete={() =>
                    void attempt(link.request('plan:remove', { kind: 'timer', id: timer.id }))
                  }
                />
              </li>
            );
          })}
        </Rows>
      )}
    </Panel>
  );
}

const REPEAT_LABEL = { none: 'Once', daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly' };

function Reminders({ reminders, today }: { reminders: Reminder[]; today: string }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [at, setAt] = useState('');
  const [repeat, setRepeat] = useState<Reminder['repeat']>('none');
  // Shown ones first, because they still need an answer.
  const sorted = [...reminders].sort((a, b) => Number(!!b.firedAt) - Number(!!a.firedAt));

  return (
    <Panel
      title="Reminders"
      action={
        <Button
          onClick={() => {
            setAdding(!adding);
          }}
        >
          {adding ? 'Close' : 'New'}
        </Button>
      }
    >
      {adding && (
        <form
          className="mb-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void attempt(link.request('plan:remind', { text, at, repeat })).then((saved) => {
              if (!saved) return;
              setText('');
              setAdding(false);
            });
          }}
        >
          <input
            aria-label="Reminder"
            placeholder="Remind me to"
            required
            maxLength={300}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
            className={fieldStyle}
          />
          <div className="flex gap-2">
            <input
              type="datetime-local"
              aria-label="Time"
              required
              value={at}
              onChange={(event) => {
                setAt(event.target.value);
              }}
              className={`${fieldStyle} min-w-0 flex-1`}
            />
            <select
              aria-label="Repeat"
              value={repeat}
              onChange={(event) => {
                setRepeat(event.target.value as Reminder['repeat']);
              }}
              className={`${fieldStyle} w-32!`}
            >
              {REPEATS.map((value) => (
                <option key={value} value={value}>
                  {REPEAT_LABEL[value]}
                </option>
              ))}
            </select>
            <Button type="submit" tone="primary" className="h-10">
              Save
            </Button>
          </div>
        </form>
      )}
      {sorted.length === 0 ? (
        <Empty>Nothing set. Say “remind me to call Sam at 5”.</Empty>
      ) : (
        <Rows>
          {sorted.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm break-words">{item.text}</p>
                <p className={`text-xs ${item.firedAt ? 'text-warn' : 'text-muted'}`}>
                  {item.firedAt ? 'Due since ' : ''}
                  {dayOf(new Date(item.at)) === today
                    ? clock(item.at)
                    : `${new Date(item.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${clock(item.at)}`}
                  {item.repeat !== 'none' && `, ${REPEAT_LABEL[item.repeat].toLowerCase()}`}
                </p>
              </div>
              {item.firedAt ? (
                <>
                  <Button onClick={() => void attempt(link.request('plan:snooze', item.id))}>
                    10 min
                  </Button>
                  <IconButton
                    icon="done"
                    label={`Dismiss ${item.text}`}
                    onClick={() =>
                      void attempt(link.request('plan:remove', { kind: 'reminder', id: item.id }))
                    }
                  />
                </>
              ) : (
                <DeleteButton
                  label={`Delete ${item.text}`}
                  onDelete={() =>
                    void attempt(link.request('plan:remove', { kind: 'reminder', id: item.id }))
                  }
                />
              )}
            </li>
          ))}
        </Rows>
      )}
    </Panel>
  );
}

function Briefs({ plan }: { plan: PlanView }) {
  const newest = [...plan.briefs].sort((a, b) => b.at.localeCompare(a.at))[0];
  return (
    <Panel
      title="Brief"
      action={
        <div className="flex gap-2">
          <Button onClick={() => void attempt(link.request('plan:brief', 'morning'))}>Today</Button>
          <Button onClick={() => void attempt(link.request('plan:brief', 'evening'))}>Recap</Button>
        </div>
      }
    >
      {!newest ? (
        <Empty>See your day at a glance. Set a time for it in Settings, under Planning.</Empty>
      ) : (
        <div className="rounded-xl border border-line bg-raised px-4 py-3.5 text-sm">
          <p className="text-xs text-muted">
            {newest.id === 'morning' ? 'Morning brief' : 'Recap'},{' '}
            {new Date(newest.at).toLocaleString([], {
              weekday: 'long',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
          {newest.sections.length === 0 && <p className="mt-2">Nothing planned.</p>}
          {newest.sections.map((section) => (
            <div key={section.title} className="mt-3">
              <h3 className="font-semibold">{section.title}</h3>
              <ul className="mt-1 space-y-0.5 text-muted">
                {section.lines.map((line, index) => (
                  <li key={index} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Notes({ plan }: { plan: PlanView }) {
  const [text, setText] = useState('');
  return (
    <Panel title="Notes">
      <form
        className="mb-3 flex items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          void attempt(link.request('plan:note', { id: null, text })).then((saved) => {
            if (saved) setText('');
          });
        }}
      >
        <textarea
          aria-label="New note"
          placeholder="Write a note"
          rows={1}
          maxLength={5000}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
          className={`${fieldStyle} h-auto! min-h-10 resize-y py-2.5 leading-snug`}
        />
        <Button type="submit" className="h-10">
          Save
        </Button>
      </form>
      {plan.notes.length === 0 ? (
        <Empty>No notes yet. Say “note: bring the blue folder” to add one.</Empty>
      ) : (
        <Rows>
          {plan.notes.map((note) => (
            <li key={note.id} className="flex items-start gap-3 px-4 py-2">
              <p className="min-w-0 flex-1 py-1 text-sm break-words whitespace-pre-wrap select-text">
                {note.text}
              </p>
              <DeleteButton
                label="Delete note"
                onDelete={() =>
                  void attempt(link.request('plan:remove', { kind: 'note', id: note.id }))
                }
              />
            </li>
          ))}
        </Rows>
      )}
    </Panel>
  );
}
