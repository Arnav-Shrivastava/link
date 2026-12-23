import type { RunAgent } from '../task/controller';
import { Taint, type ToolRunner } from '../tools/runner';
import type { LocalCall } from './commands';

/** Runs one tool that the user named themselves. */
export function runDirect(runner: ToolRunner, call: LocalCall): RunAgent {
  return async (task) => {
    const update = task.addStep('tool', 'Checking the request');
    const outcome = await runner.call(call.tool, call.input, {
      origin: 'direct',
      taint: new Taint(),
      guide: task.session.guide,
      signal: task.session.signal,
      confirm: task.confirm,
      onDescribed: (title) => {
        update('running', title);
      },
    });
    if (outcome.state === 'done') {
      update('done');
      return outcome.result.text;
    }
    update(outcome.state === 'skipped' ? 'skipped' : 'failed');
    if (outcome.state === 'skipped') return 'Skipped.';
    throw new Error(outcome.reason);
  };
}
