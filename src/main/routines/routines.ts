import { routineSchema, type Routine, type RoutineStep } from '../../shared/routines';
import { OK, outcomeOf } from '../assistant/feature';
import { newId, type Collection, type Store } from '../core/store';
import type { RunAgent } from '../task/controller';
import { Taint, type ToolRunner } from '../tools/runner';
import type { Handlers } from '../ui/ipc';

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The tool behind each kind of step. Opening an app has none, because it acts on the screen. */
export function toolFor(step: RoutineStep): { tool: string; input: unknown } | null {
  switch (step.kind) {
    case 'open_app':
      return null;
    case 'timer':
      return { tool: 'timer_start', input: { label: step.label, minutes: step.minutes } };
    case 'focus':
      return {
        tool: 'focus_start',
        input: { minutes: step.minutes, breakMinutes: step.breakMinutes },
      };
    case 'task':
      return { tool: 'task_add', input: { title: step.title, due: null } };
    case 'music':
      return { tool: 'spotify_play', input: { query: step.query, kind: 'playlist' } };
    case 'pause_music':
      return { tool: 'spotify_control', input: { action: 'pause' } };
    case 'home':
      return { tool: 'home_control', input: { entity: step.entity, action: step.action } };
  }
}

/** Runs each step through the same checks as any other action. One failure does not end the rest. */
export function runRoutine(routine: Routine, runner: ToolRunner): RunAgent {
  return async (task) => {
    const { session } = task;
    const problems: string[] = [];
    const taint = new Taint();
    for (const step of routine.steps) {
      await session.checkpoint();
      const call = toolFor(step);
      if (!call) {
        if (step.kind !== 'open_app') continue;
        const outcome = await task.actDirect({ type: 'open_app', name: step.name });
        session.signal.throwIfAborted();
        if (outcome.state !== 'done') {
          problems.push(
            `${step.name}: ${outcome.state === 'failed' ? outcome.reason : 'skipped.'}`,
          );
        }
        continue;
      }
      const found = runner.tools.find((item) => item.name === call.tool);
      const update = task.addStep('tool', 'Checking the step');
      if (!found?.routine) {
        const reason = 'Connect this service in Integrations first.';
        update('failed', reason);
        problems.push(reason);
        continue;
      }
      let title = call.tool;
      const outcome = await runner.call(call.tool, call.input, {
        origin: 'routine',
        taint,
        guide: session.guide,
        signal: session.signal,
        confirm: task.confirm,
        onDescribed: (text) => {
          title = text;
          update('running', text);
        },
      });
      update(
        outcome.state === 'done' ? 'done' : outcome.state === 'skipped' ? 'skipped' : 'failed',
      );
      if (outcome.state !== 'done') problems.push(`${title}: ${outcome.reason}`);
    }
    const worked = routine.steps.length - problems.length;
    if (problems.length === 0) return `${routine.name} is ready.`;
    return `${worked} of ${routine.steps.length} steps worked.\n${problems.join('\n')}`;
  };
}

export function createRoutines(store: Store, runner: () => ToolRunner, onChange: () => void) {
  const saved: Collection<Routine> = store.collection('routines', routineSchema);
  const all = () => saved.all().sort((a, b) => a.name.localeCompare(b.name));

  /** "Start study mode", "run study mode" or just "study mode". */
  const match = (text: string): Routine | null => {
    const wanted = plain(text).replace(/^(please )?(start|run|begin|do) (my |the )?/, '');
    const same = (name: string) => {
      const key = plain(name);
      return [key, `${key} mode`, `${key} routine`].includes(wanted);
    };
    return all().find((item) => same(item.name)) ?? null;
  };

  const handlers = {
    'routine:save': ({ id, name, steps }) =>
      outcomeOf(() => {
        const clash = all().some((item) => item.id !== id && plain(item.name) === plain(name));
        if (clash) throw new Error('Another routine has that name.');
        if (!plain(name)) throw new Error('Use letters or numbers in the name.');
        saved.put({ id: id ?? newId(), name, steps });
        onChange();
      }),
    'routine:delete': (id) => {
      saved.delete(id);
      onChange();
      return OK;
    },
  } satisfies Partial<Handlers>;

  return {
    view: all,
    handlers,
    command: (text: string): RunAgent | null => {
      const routine = match(text);
      return routine && runRoutine(routine, runner());
    },
  };
}
