import { z } from 'zod';
import { toStrict, type Json } from '../agent/schema';
import type { Respond } from '../core/openai';
import { readAnswer } from '../core/openai';
import { addUsage, type TokenUsage } from '../core/prices';
import type { AgentTask, RunAgent } from '../task/controller';
import { Taint, type ToolRunner } from '../tools/runner';
import type { Tool } from '../tools/tool';
import type { Source } from '../../shared/task';
import type { Conversation } from './conversation';
import { assistantRules } from './prompt';
import { asData } from './untrusted';

export interface AssistantOptions {
  respond: Respond;
  runner: ToolRunner;
  /** Operates the screen, one approved step at a time. */
  useScreen: RunAgent;
  conversation: Conversation;
  /** What the user asked Link to remember. */
  memories: () => string[];
  estimateCost: (model: string, usage: TokenUsage) => number | null;
  now?: () => Date;
}

const ASK = 'ask_user';
const SCREEN = 'use_computer';
const askSchema = z.strictObject({ question: z.string().min(1).max(500) });
const screenSchema = z.strictObject({});

const functionTool = (name: string, description: string, schema: z.ZodType) => ({
  type: 'function' as const,
  name,
  description,
  strict: true,
  parameters: toStrict(z.toJSONSchema(schema) as Json),
});

const describeTool = (tool: Tool) =>
  tool.rawSchema
    ? {
        type: 'function' as const,
        name: tool.name,
        description: tool.description,
        strict: false,
        parameters: tool.rawSchema,
      }
    : functionTool(tool.name, tool.description, tool.input);

function parseJson(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? '');
  } catch {
    return undefined;
  }
}

/** Decides how to handle a request: answer, ask, call a tool, or operate the screen. */
export function createAssistant(options: AssistantOptions): RunAgent {
  const { respond, runner, conversation } = options;

  return async function run(task) {
    const { session, settings } = task;
    if (task.guideRequested) return options.useScreen(task);

    const taint = new Taint();
    const sources: Source[] = [];
    let usage: TokenUsage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
    /** Tokens and cost of the screen agent, which counts its own. */
    let screen = { inputTokens: 0, outputTokens: 0, estimatedUsd: 0 as number | null };
    const showUsage = () => {
      const cost = options.estimateCost(settings.model, usage);
      task.setUsage({
        inputTokens: usage.input + screen.inputTokens,
        outputTokens: usage.output + screen.outputTokens,
        estimatedUsd:
          cost === null || screen.estimatedUsd === null ? null : cost + screen.estimatedUsd,
      });
    };

    const input: unknown[] = [];
    const say = (role: 'user' | 'assistant', text: string) => {
      input.push({ role, content: text });
    };
    for (const turn of conversation.recent()) {
      say('user', turn.user);
      if (turn.taint) taint.mark(turn.taint);
      say('user', `Link answered:\n${asData('earlier answer', turn.reply)}`);
    }
    say('user', session.goal);

    const instructions = assistantRules(options.now?.() ?? new Date(), options.memories());
    const tools = [
      functionTool(ASK, 'Ask the user one short question when you cannot go on.', askSchema),
      functionTool(
        SCREEN,
        'Operate the apps on the screen to do what the user asked: open, click, type, change a setting. It receives the user’s own request word for word. Prefer another tool if one fits.',
        screenSchema,
      ),
      ...runner.tools.map(describeTool),
    ];

    const finish = (reply: string) => {
      conversation.add(session.goal, reply, sources, taint.source);
      return reply;
    };
    const failures = new Map<string, number>();

    for (let step = 0; step < settings.stepLimit; step++) {
      await session.checkpoint();
      for (const text of session.takeAdditions()) say('user', text);
      const used = usage.input + usage.output + screen.inputTokens + screen.outputTokens;
      if (used >= settings.tokenBudget) {
        throw new Error('Link stopped because this task reached your token budget.');
      }
      task.setStatus('thinking');
      const reply = await respond(
        { model: settings.model, instructions, input, tools, parallel_tool_calls: false },
        session.signal,
      );
      usage = addUsage(usage, reply.usage);
      showUsage();
      if ((await session.checkpoint()) || session.hasAdditions()) continue;

      const call = reply.output.find((item) => item.type === 'function_call');
      if (!call) {
        const { text } = readAnswer(reply.output);
        if (!text) throw new Error('The model did not give a usable answer. Try again.');
        return finish(text);
      }
      // Reasoning items must go back with the call that they belong to.
      input.push(...reply.output);
      const answer = (output: unknown) => {
        input.push({ type: 'function_call_output', call_id: call.call_id, output });
      };
      const args = parseJson(call.arguments);

      if (call.name === ASK) {
        const question = askSchema.safeParse(args).data?.question;
        if (!question) {
          answer('That input is not valid.');
          continue;
        }
        const update = task.addStep('ask', question);
        const text = await task.ask(question);
        update('done');
        task.addStep('you', text)('done');
        answer('The user answered in the next message.');
        say('user', text);
        continue;
      }
      if (call.name === SCREEN) {
        // Whatever is on the screen may have been written by anyone.
        taint.mark('the screen');
        const summary = await options.useScreen(
          withScreenUsage(task, (value) => {
            screen = value;
            showUsage();
          }),
        );
        answer(asData('screen agent', summary));
        // The screen agent finishes the request or says why it could not.
        return finish(summary);
      }

      const update = task.addStep('tool', 'Checking the request');
      const outcome = await runner.call(call.name ?? '', args, {
        origin: 'model',
        taint,
        guide: false,
        signal: session.signal,
        confirm: task.confirm,
        onDescribed: (title) => {
          update('running', title);
        },
      });
      if (outcome.state !== 'done') {
        update(outcome.state === 'skipped' ? 'skipped' : 'failed');
        const key = `${call.name ?? ''} ${call.arguments ?? ''}`;
        const count = (failures.get(key) ?? 0) + 1;
        failures.set(key, count);
        if (count >= 2)
          throw new Error(`Link stopped because the same step failed twice. ${outcome.reason}`);
        const text = `${outcome.state}: ${outcome.reason}`;
        answer(outcome.state === 'failed' ? asData(call.name ?? '', text) : text);
        continue;
      }
      update('done');
      const { result, untrusted } = outcome;
      for (const source of result.sources ?? []) {
        if (!sources.some((item) => item.url === source.url)) sources.push(source);
      }
      task.setSources(sources);
      const text = untrusted ? asData(call.name ?? '', result.text) : result.text;
      answer(
        result.images?.length
          ? [
              { type: 'input_text', text },
              ...result.images.map((image) => ({ type: 'input_image', image_url: image })),
            ]
          : text,
      );
    }
    throw new Error(`Link stopped after ${settings.stepLimit} steps, which is your limit.`);
  };
}

type Usage = Parameters<AgentTask['setUsage']>[0];

function withScreenUsage(task: AgentTask, onUsage: (usage: NonNullable<Usage>) => void): AgentTask {
  return {
    ...task,
    setUsage: (usage) => {
      if (usage) onUsage(usage);
    },
  };
}
