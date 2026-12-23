import type { Settings } from '../../shared/settings';
import type { ActivityLog } from '../core/activity';
import { errorText } from '../core/redact';
import type { ApprovalRequest } from '../task/actor';
import { decide, type Origin } from './gate';
import type { Tool, ToolResult } from './tool';

/** Whether a task has read text written by other people. Once set, it stays set. */
export class Taint {
  #source: string | null;

  constructor(source: string | null = null) {
    this.#source = source;
  }
  get tainted(): boolean {
    return this.#source !== null;
  }
  get source(): string | null {
    return this.#source;
  }
  mark(source: string): void {
    this.#source ??= source;
  }
}

export interface CallContext {
  origin: Origin;
  taint: Taint;
  guide: boolean;
  signal: AbortSignal;
  /** Shows the approval card and waits for a click. Background work has nobody to ask. */
  confirm: ((request: ApprovalRequest) => Promise<'approve' | 'skip'>) | null;
  onDescribed?: (title: string) => void;
}

export type CallOutcome =
  | { state: 'done'; result: ToolResult; untrusted: boolean }
  | { state: 'skipped' | 'denied' | 'failed'; reason: string };

export interface RunnerOptions {
  /** Read on every call, because integrations and extensions come and go. */
  tools: () => Tool[];
  settings: () => Settings;
  log: Pick<ActivityLog, 'add'>;
}

/** The only code that runs a tool. Every call is checked, approved if needed, and logged. */
export class ToolRunner {
  constructor(private readonly options: RunnerOptions) {}

  get tools(): Tool[] {
    return this.options.tools();
  }

  async call(name: string, input: unknown, context: CallContext): Promise<CallOutcome> {
    const { signal, taint } = context;
    signal.throwIfAborted();
    const found = this.tools.find((item) => item.name === name);
    const call = found?.bind(input);
    if (!found || !call) {
      return { state: 'failed', reason: found ? 'That input is not valid.' : 'No such tool.' };
    }

    let title = name;
    const finish = (outcome: CallOutcome): CallOutcome => {
      this.options.log.add({
        kind: context.origin === 'background' ? 'background' : 'tool',
        title,
        outcome: outcome.state === 'done' ? 'Done.' : outcome.reason,
        details: [],
      });
      return outcome;
    };

    try {
      const card = await call.card();
      title = card.title;
      context.onDescribed?.(title);
      const check = () => {
        const { mode, paused } = this.options.settings();
        const { risk, reason, egress, memory } = call;
        const { origin, guide } = context;
        const { tainted } = taint;
        return decide({ risk, reason, egress, memory, origin, guide, tainted, mode, paused });
      };
      const verdict = check();
      if (verdict.kind === 'deny') return finish({ state: 'denied', reason: verdict.reason });
      if (verdict.kind === 'confirm') {
        if (!context.confirm) {
          return finish({ state: 'denied', reason: 'This needs a click, and nobody was asked.' });
        }
        const answer = await context.confirm({
          title,
          detail: card.detail ?? null,
          app: card.app ?? null,
          reason: verdict.reason,
          critical: verdict.critical,
          bounds: null,
        });
        signal.throwIfAborted();
        if (answer === 'skip') return finish({ state: 'skipped', reason: 'You skipped this.' });
        // Link may have been paused while the card was open.
        const again = check();
        if (again.kind === 'deny') return finish({ state: 'denied', reason: again.reason });
      }
      // Marked before running, so that a failure message counts as untrusted too.
      if (found.untrusted) taint.mark(name);
      const result = await call.run(signal);
      return finish({ state: 'done', result, untrusted: found.untrusted });
    } catch (error) {
      if (signal.aborted) {
        finish({ state: 'failed', reason: 'Stopped.' });
        signal.throwIfAborted();
      }
      return finish({ state: 'failed', reason: errorText(error) });
    }
  }
}
