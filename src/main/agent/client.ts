import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { TokenUsage } from '../core/prices';
import { stepSchema, TOOL_NAME, type ModelStep, type toolFor } from './schema';

const replySchema = z.object({
  status: z.string(),
  incomplete_details: z.object({ reason: z.string().optional() }).nullish(),
  output: z.array(
    z.looseObject({
      type: z.string(),
      name: z.string().optional(),
      arguments: z.string().optional(),
      content: z.unknown().optional(),
    }),
  ),
  usage: z
    .object({
      input_tokens: z.number(),
      input_tokens_details: z
        .object({ cached_tokens: z.number().default(0), cache_write_tokens: z.number().default(0) })
        .optional(),
      output_tokens: z.number(),
    })
    .nullish(),
});

export type InputPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail: 'original' };

export interface ModelRequest {
  model: string;
  instructions: string;
  input: { role: 'user'; content: InputPart[] }[];
  tool: ReturnType<typeof toolFor>;
  signal: AbortSignal;
}

export interface ModelReply {
  /** Null when the reply did not match the schema. */
  step: ModelStep | null;
  usage: TokenUsage;
}

export type AskModel = (request: ModelRequest) => Promise<ModelReply>;

/** Calls the Responses API. Error messages never include the request, the key or OpenAI's text. */
export function createModelClient(
  baseUrl: string,
  readKey: () => Promise<string | null>,
  request: typeof fetch = fetch,
  retryDelayMs = 1500,
): AskModel {
  return async ({ model, instructions, input, tool, signal }) => {
    const key = await readKey();
    if (!key) throw new Error('This request needs OpenAI. Add your key in Settings.');
    const body = JSON.stringify({
      model,
      instructions,
      input,
      tools: [tool],
      tool_choice: { type: 'function', name: TOOL_NAME },
      parallel_tool_calls: false,
      reasoning: { effort: 'low' },
      max_output_tokens: 4000,
      // Screenshots must not be kept for later retrieval.
      store: false,
    });

    let response: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(retryDelayMs * attempt, undefined, { signal });
      signal.throwIfAborted();
      try {
        response = await request(`${baseUrl}/responses`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body,
          signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
        });
      } catch {
        signal.throwIfAborted();
        response = null;
        continue;
      }
      if (response.status !== 429 && response.status < 500) break;
    }
    if (!response) throw new Error('Could not reach OpenAI. Check your connection and try again.');
    if (!response.ok) throw new Error(explain(response.status, model));

    const parsed = replySchema.safeParse(await response.json().catch(() => null));
    signal.throwIfAborted();
    if (!parsed.success) throw new Error('OpenAI sent an unexpected reply. Try again.');
    const { status, output, usage, incomplete_details: incomplete } = parsed.data;
    if (JSON.stringify(output).includes('"type":"refusal"')) {
      throw new Error('The model declined this request.');
    }
    if (status !== 'completed') {
      throw new Error(
        incomplete?.reason === 'max_output_tokens'
          ? 'The model ran out of room to answer. Try a smaller request.'
          : 'The model could not finish its answer. Try again.',
      );
    }
    const calls = output.filter((item) => item.type === 'function_call');
    return {
      step: calls.length === 1 && calls[0]?.name === TOOL_NAME ? parse(calls[0].arguments) : null,
      usage: {
        input: usage?.input_tokens ?? 0,
        cached: usage?.input_tokens_details?.cached_tokens ?? 0,
        cacheWrite: usage?.input_tokens_details?.cache_write_tokens ?? 0,
        output: usage?.output_tokens ?? 0,
      },
    };
  };
}

function parse(text: string | undefined): ModelStep | null {
  try {
    const result = stepSchema.safeParse(JSON.parse(text ?? ''));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function explain(status: number, model: string): string {
  switch (status) {
    case 401:
      return 'OpenAI did not accept your key. Replace it in Settings.';
    case 403:
    case 404:
      return `Your key cannot use ${model}. Choose another model in Settings.`;
    case 429:
      return 'OpenAI says you have reached a rate or spending limit. Check your OpenAI account.';
    case 400:
      return `OpenAI rejected the request. Check that ${model} accepts images and function calls.`;
    default:
      return `OpenAI had a problem (error ${status}). Try again in a moment.`;
  }
}
