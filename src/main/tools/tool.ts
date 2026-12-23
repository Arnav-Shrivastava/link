import type { z } from 'zod';
import type { Source } from '../../shared/task';
import type { Risk } from './gate';

export interface ToolResult {
  text: string;
  /** Data URLs for the model to look at. Held in memory only. */
  images?: string[];
  sources?: Source[];
}

export interface ToolCard {
  title: string;
  /** Everything that will be sent or changed, in full. */
  detail?: string | null;
  app?: string | null;
}

export interface ToolDefinition<I> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  risk: Risk | ((input: I) => Risk);
  /** Why it always needs a click. Shown on the card. */
  reason?: string;
  /** The result contains text that other people wrote. */
  untrusted?: boolean;
  egress?: boolean;
  memory?: boolean;
  /** Can be a step in a routine. */
  routine?: boolean;
  /** A JSON Schema from an extension, used as it is instead of the zod schema. */
  rawSchema?: Record<string, unknown>;
  /** Built from the checked input, never from the model's words about it. */
  card: (input: I) => ToolCard | Promise<ToolCard>;
  run: (input: I, signal: AbortSignal) => Promise<ToolResult | string>;
}

/** A tool whose input type has been sealed in, so that different tools fit in one list. */
export interface Tool {
  readonly name: string;
  readonly description: string;
  readonly input: z.ZodType;
  readonly untrusted: boolean;
  readonly routine: boolean;
  readonly rawSchema: Record<string, unknown> | null;
  /** Checks the input. Null means that it does not match and must be refused. */
  bind(input: unknown): BoundCall | null;
}

export interface BoundCall {
  risk: Risk;
  reason: string;
  egress: boolean;
  memory: boolean;
  card(): Promise<ToolCard>;
  run(signal: AbortSignal): Promise<ToolResult>;
}

export function tool<I>(definition: ToolDefinition<I>): Tool {
  const { risk } = definition;
  return {
    name: definition.name,
    description: definition.description,
    input: definition.input,
    untrusted: definition.untrusted ?? false,
    routine: definition.routine ?? false,
    rawSchema: definition.rawSchema ?? null,
    bind: (raw) => {
      const parsed = definition.input.safeParse(raw);
      if (!parsed.success) return null;
      const input = parsed.data;
      return {
        risk: typeof risk === 'function' ? risk(input) : risk,
        reason: definition.reason ?? 'This always needs your approval.',
        egress: definition.egress ?? false,
        memory: definition.memory ?? false,
        card: async () => definition.card(input),
        run: async (signal) => {
          const result = await definition.run(input, signal);
          return typeof result === 'string' ? { text: result } : result;
        },
      };
    },
  };
}
