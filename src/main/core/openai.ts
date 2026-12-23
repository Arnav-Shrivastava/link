import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { TokenUsage } from './prices';

const itemSchema = z.looseObject({
  type: z.string(),
  name: z.string().optional(),
  arguments: z.string().optional(),
  call_id: z.string().optional(),
  content: z.unknown().optional(),
});
const replySchema = z.object({
  status: z.string(),
  incomplete_details: z.object({ reason: z.string().optional() }).nullish(),
  output: z.array(itemSchema),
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
const messageSchema = z.array(
  z.looseObject({
    type: z.string(),
    text: z.string().optional(),
    annotations: z
      .array(
        z.looseObject({
          type: z.string(),
          url: z.string().optional(),
          title: z.string().optional(),
        }),
      )
      .optional(),
  }),
);

export type OutputItem = z.infer<typeof itemSchema>;

export interface ModelOutput {
  output: OutputItem[];
  usage: TokenUsage;
}

/** Sends one request to the Responses API. The body needs at least a model. */
export type Respond = (
  body: { model: string } & Record<string, unknown>,
  signal: AbortSignal,
) => Promise<ModelOutput>;

/** Checked before each request and told the result after it. */
export interface Budget {
  check(): void;
  add(model: string, usage: TokenUsage, webSearches: number): void;
}

/** The one way to reach the model. Error messages never include the request, key or OpenAI's text. */
export function createResponder(
  baseUrl: string,
  readKey: () => Promise<string | null>,
  budget: Budget,
  request: typeof fetch = fetch,
  retryDelayMs = 1500,
): Respond {
  return async (body, signal) => {
    const key = await readKey();
    if (!key) throw new Error('This request needs OpenAI. Add your key in Settings.');
    budget.check();
    const text = JSON.stringify({
      reasoning: { effort: 'low' },
      max_output_tokens: 4000,
      ...body,
      // Screenshots and private text must not be kept for later retrieval.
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
          body: text,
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
    if (!response.ok) throw new Error(explain(response.status, body.model));

    const parsed = replySchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      signal.throwIfAborted();
      throw new Error('OpenAI sent an unexpected reply. Try again.');
    }
    const { status, output, usage: used, incomplete_details: incomplete } = parsed.data;
    const usage: TokenUsage = {
      input: used?.input_tokens ?? 0,
      cached: used?.input_tokens_details?.cached_tokens ?? 0,
      cacheWrite: used?.input_tokens_details?.cache_write_tokens ?? 0,
      output: used?.output_tokens ?? 0,
    };
    // Paid for, even if the answer turns out to be unusable or the user has stopped the task.
    budget.add(body.model, usage, output.filter((item) => item.type === 'web_search_call').length);
    signal.throwIfAborted();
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
    return { output, usage };
  };
}

export interface Answer {
  text: string;
  citations: { url: string; title: string }[];
}

/** Joins the text of a reply and collects the web pages it cites. */
export function readAnswer(output: readonly OutputItem[]): Answer {
  const parts = output
    .filter((item) => item.type === 'message')
    .flatMap((item) => messageSchema.safeParse(item.content).data ?? []);
  const citations = new Map<string, string>();
  for (const note of parts.flatMap((part) => part.annotations ?? [])) {
    if (note.type === 'url_citation' && note.url) citations.set(note.url, note.title ?? note.url);
  }
  return {
    text: parts
      .map((part) => part.text ?? '')
      .join('')
      .trim(),
    citations: [...citations].map(([url, title]) => ({ url, title })),
  };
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
