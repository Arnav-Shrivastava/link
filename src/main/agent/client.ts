import type { Respond } from '../core/openai';
import type { TokenUsage } from '../core/prices';
import { stepSchema, TOOL_NAME, type ModelStep, type toolFor } from './schema';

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

/** Asks for exactly one screen action. */
export function createModelClient(respond: Respond): AskModel {
  return async ({ model, instructions, input, tool, signal }) => {
    const { output, usage } = await respond(
      {
        model,
        instructions,
        input,
        tools: [tool],
        tool_choice: { type: 'function', name: TOOL_NAME },
        parallel_tool_calls: false,
      },
      signal,
    );
    const calls = output.filter((item) => item.type === 'function_call');
    return {
      step: calls.length === 1 && calls[0]?.name === TOOL_NAME ? parse(calls[0].arguments) : null,
      usage,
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
