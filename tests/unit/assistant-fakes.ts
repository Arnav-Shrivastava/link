import { randomBytes } from 'node:crypto';
import { vi } from 'vitest';
import { Conversation } from '../../src/main/assistant/conversation';
import { createAssistant } from '../../src/main/assistant/loop';
import { ActivityLog, activitySchema } from '../../src/main/core/activity';
import type { Respond } from '../../src/main/core/openai';
import { Store } from '../../src/main/core/store';
import { TaskController, type RunAgent } from '../../src/main/task/controller';
import { ToolRunner } from '../../src/main/tools/runner';
import type { Tool } from '../../src/main/tools/tool';
import { DEFAULT_SETTINGS, type Settings } from '../../src/shared/settings';
import type { TaskView } from '../../src/shared/task';
import { fakeAdapter, fakeScreen } from './fakes';

export const memoryStore = () => new Store(':memory:', randomBytes(32));

/** What the stand-in model does next: call a tool, or answer. */
export type Move = { call: string; input: unknown } | { say: string };

const WAIT = { interval: 4, timeout: 2000 };

export function setupAssistant(options: {
  tools: Tool[];
  moves: Move[];
  settings?: Partial<Settings>;
  useScreen?: RunAgent;
  memories?: string[];
  localCommand?: (text: string) => RunAgent | null;
}) {
  const settings = { current: { ...DEFAULT_SETTINGS, ...options.settings } };
  const log = new ActivityLog(memoryStore().collection('activity', activitySchema));
  const runner = new ToolRunner({
    tools: () => options.tools,
    settings: () => settings.current,
    log,
  });
  const bodies: Record<string, unknown>[] = [];
  const respond: Respond = (body) => {
    // The loop keeps adding to the same list, so take a copy.
    bodies.push(structuredClone(body));
    const move = options.moves.shift();
    if (!move) throw new Error('No move left');
    return Promise.resolve({
      output: [
        'call' in move
          ? {
              type: 'function_call',
              name: move.call,
              call_id: `c${bodies.length}`,
              arguments: JSON.stringify(move.input),
            }
          : { type: 'message', content: [{ type: 'output_text', text: move.say }] },
      ],
      usage: { input: 100, cached: 0, cacheWrite: 0, output: 10 },
    });
  };
  const conversation = new Conversation();
  const adapter = fakeAdapter();
  const controller = new TaskController({
    adapter,
    screen: fakeScreen(),
    settings: () => settings.current,
    macKeys: false,
    addHistory: () => undefined,
    onChange: () => undefined,
    ...(options.localCommand ? { localCommand: options.localCommand } : {}),
    runAgent: createAssistant({
      respond,
      runner,
      conversation,
      memories: () => options.memories ?? [],
      estimateCost: () => 0,
      useScreen: options.useScreen ?? (() => Promise.resolve('Done on the screen.')),
    }),
  });
  const reach = (status: TaskView['status']) =>
    vi.waitFor(() => {
      if (controller.view.status !== status) {
        throw new Error(`${controller.view.status}: ${controller.view.message ?? ''}`);
      }
    }, WAIT);
  const decide = (decision: 'approve' | 'skip') =>
    controller.decide(controller.view.approval?.id ?? 0, decision);
  return { adapter, bodies, controller, conversation, decide, log, reach, runner, settings };
}
