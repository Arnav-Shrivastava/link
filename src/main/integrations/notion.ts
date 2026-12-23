import { z } from 'zod';
import { tool, type Tool } from '../tools/tool';
import { callApi, type ApiRequest } from './http';
import type { Secrets } from './secrets';

const savedSchema = z.object({ token: z.string() });
const titled = z.looseObject({
  id: z.string(),
  object: z.string(),
  title: z.array(z.object({ plain_text: z.string() })).optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
});
const titleProperty = z.object({
  type: z.literal('title'),
  title: z.array(z.object({ plain_text: z.string() })),
});

function titleOf(item: z.infer<typeof titled>): string {
  const parts =
    item.title ??
    Object.values(item.properties ?? {})
      .map((value) => titleProperty.safeParse(value).data?.title)
      .find(Boolean);
  return parts?.map((part) => part.plain_text).join('') || '(untitled)';
}

/** The pages that the user shared with their own Notion connection. */
export class Notion {
  #token: string | null = null;

  constructor(
    private readonly secrets: Secrets,
    private readonly base: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async load(): Promise<void> {
    this.#token = (await this.secrets.get('notion', savedSchema))?.token ?? null;
  }

  get state(): 'off' | 'connected' {
    return this.#token ? 'connected' : 'off';
  }

  async connect(token: string): Promise<void> {
    const old = this.#token;
    this.#token = token;
    try {
      await this.#call('/users/me', { schema: z.unknown(), signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      this.#token = old;
      throw error;
    }
    await this.secrets.set('notion', { token });
  }

  disconnect(): void {
    this.#token = null;
    this.secrets.delete('notion');
  }

  #call<T = undefined>(
    path: string,
    options: Omit<ApiRequest<T>, 'service' | 'url' | 'headers'>,
  ): Promise<T> {
    return callApi<T>(
      {
        ...options,
        service: 'Notion',
        url: `${this.base}${path}`,
        headers: { Authorization: `Bearer ${this.#token ?? ''}`, 'Notion-Version': '2026-12-01' },
        explain: {
          404: 'Notion could not find that page. Share it with your Link connection in Notion.',
        },
      },
      this.request,
    );
  }

  tools(): Tool[] {
    const id = z.string().regex(/^[0-9a-f-]{32,36}$/i);
    return [
      tool({
        name: 'notion_search',
        description: 'Find Notion pages by title.',
        input: z.strictObject({ query: z.string().max(200) }),
        risk: 'read',
        untrusted: true,
        card: ({ query }) => ({ title: `Search Notion for "${query}"`, app: 'Notion' }),
        run: async ({ query }, signal) => {
          const { results } = await this.#call('/search', {
            method: 'POST',
            json: { query, page_size: 20, filter: { property: 'object', value: 'page' } },
            schema: z.object({ results: z.array(titled) }),
            signal,
          });
          return (
            results.map((item) => `${titleOf(item)} [id ${item.id}]`).join('\n') ||
            'No pages match.'
          );
        },
      }),
      tool({
        name: 'notion_read',
        description: 'Read a Notion page, by its id.',
        input: z.strictObject({ id }),
        risk: 'read',
        untrusted: true,
        card: () => ({ title: 'Read a Notion page', app: 'Notion' }),
        run: async (input, signal) => {
          const page = await this.#call(`/pages/${input.id}/markdown`, {
            schema: z.object({ markdown: z.string(), truncated: z.boolean().default(false) }),
            signal,
          });
          return page.markdown + (page.truncated ? '\n[The rest was left out.]' : '');
        },
      }),
      tool({
        name: 'notion_create',
        description: 'Create a page inside another Notion page, with Markdown content.',
        input: z.strictObject({
          parentId: id,
          title: z.string().min(1).max(200),
          markdown: z.string().max(20_000),
        }),
        risk: 'critical',
        reason: 'This adds a page to Notion, where other people may see it.',
        egress: true,
        card: (input) => ({
          title: `Create the page "${input.title}"`,
          detail: input.markdown,
          app: 'Notion',
        }),
        run: async (input, signal) => {
          await this.#call('/pages', {
            method: 'POST',
            json: {
              parent: { type: 'page_id', page_id: input.parentId },
              properties: { title: { title: [{ text: { content: input.title } }] } },
              markdown: input.markdown,
            },
            signal,
          });
          return `Done. Created "${input.title}" in Notion.`;
        },
      }),
    ];
  }
}
