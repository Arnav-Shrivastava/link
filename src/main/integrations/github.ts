import { z } from 'zod';
import { tool, type Tool } from '../tools/tool';
import { callApi } from './http';
import type { Secrets } from './secrets';

const savedSchema = z.object({ token: z.string().nullable() });
const user = z.object({ login: z.string() }).nullable();
const itemSchema = z.object({
  number: z.int(),
  title: z.string(),
  state: z.string(),
  user,
  body: z.string().nullable().default(null),
  comments: z.int().default(0),
  updated_at: z.string(),
  labels: z.array(z.object({ name: z.string().default('') })).default([]),
  pull_request: z.unknown().optional(),
});
const commentSchema = z.object({ user, body: z.string().nullable().default('') });
const pullSchema = z.object({
  draft: z.boolean().default(false),
  merged: z.boolean().default(false),
  additions: z.int().default(0),
  deletions: z.int().default(0),
  changed_files: z.int().default(0),
});
const fileSchema = z.object({
  filename: z.string(),
  additions: z.int(),
  deletions: z.int(),
});

/** Reads GitHub. This client has no way to send anything but GET requests. */
export class GitHub {
  #token: string | null = null;
  #on = false;

  constructor(
    private readonly secrets: Secrets,
    private readonly base: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async load(): Promise<void> {
    const saved = await this.secrets.get('github', savedSchema);
    this.#on = saved !== null;
    this.#token = saved?.token ?? null;
  }

  get state(): 'off' | 'connected' {
    return this.#on ? 'connected' : 'off';
  }

  async connect(token: string | null): Promise<void> {
    // Older tokens cannot be limited to reading.
    if (token && !token.startsWith('github_pat_')) {
      throw new Error(
        'Use a fine-grained token with read-only access. It starts with github_pat_.',
      );
    }
    this.#token = token;
    await this.get('/rate_limit', z.unknown(), AbortSignal.timeout(20_000));
    await this.secrets.set('github', { token });
    this.#on = true;
  }

  disconnect(): void {
    this.#on = false;
    this.#token = null;
    this.secrets.delete('github');
  }

  get<T>(path: string, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
    return callApi(
      {
        service: 'GitHub',
        url: `${this.base}${path}`,
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2026-03-10',
          ...(this.#token ? { Authorization: `Bearer ${this.#token}` } : {}),
        },
        schema,
        signal,
        explain: { 403: 'GitHub did not allow that, or you have reached its rate limit.' },
      },
      this.request,
    );
  }

  tools(): Tool[] {
    const repo = z.string().regex(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/);
    const clip = (text: string | null, limit: number) => (text ?? '').slice(0, limit);
    return [
      tool({
        name: 'github_list',
        description: 'List open issues or pull requests in a repository, given as owner/name.',
        input: z.strictObject({ repo, kind: z.enum(['issues', 'pulls']) }),
        risk: 'read',
        untrusted: true,
        card: (input) => ({ title: `Read open ${input.kind} in ${input.repo}`, app: 'GitHub' }),
        run: async (input, signal) => {
          const items = await this.get(
            `/repos/${input.repo}/${input.kind}?state=open&sort=updated&direction=desc&per_page=40`,
            z.array(itemSchema),
            signal,
          );
          return (
            items
              // GitHub lists pull requests as issues too.
              .filter((item) => input.kind === 'pulls' || !item.pull_request)
              .map(
                (item) =>
                  `#${item.number} ${item.title} (by ${item.user?.login ?? 'unknown'}, ${item.comments} comments, updated ${item.updated_at.slice(0, 10)}) ${item.labels.map((label) => `[${label.name}]`).join(' ')}\n${clip(item.body, 300)}`,
              )
              .join('\n\n') || `There are no open ${input.kind}.`
          );
        },
      }),
      tool({
        name: 'github_read',
        description: 'Read one issue or pull request with its comments and changed files.',
        input: z.strictObject({ repo, number: z.int().positive() }),
        risk: 'read',
        untrusted: true,
        card: (input) => ({ title: `Read ${input.repo} #${input.number}`, app: 'GitHub' }),
        run: async ({ repo: name, number }, signal) => {
          const [item, comments] = await Promise.all([
            this.get(`/repos/${name}/issues/${number}`, itemSchema, signal),
            this.get(
              `/repos/${name}/issues/${number}/comments?per_page=40`,
              z.array(commentSchema),
              signal,
            ),
          ]);
          const lines = [
            `#${item.number} ${item.title} (${item.state}, by ${item.user?.login ?? 'unknown'})`,
            clip(item.body, 8000),
          ];
          if (item.pull_request) {
            const [pull, files] = await Promise.all([
              this.get(`/repos/${name}/pulls/${number}`, pullSchema, signal),
              this.get(
                `/repos/${name}/pulls/${number}/files?per_page=60`,
                z.array(fileSchema),
                signal,
              ),
            ]);
            lines.push(
              `${pull.draft ? 'Draft. ' : ''}${pull.merged ? 'Merged. ' : ''}${pull.changed_files} files, +${pull.additions} -${pull.deletions}`,
              ...files.map((file) => `${file.filename} +${file.additions} -${file.deletions}`),
            );
          }
          lines.push(
            ...comments.map((note) => `${note.user?.login ?? 'unknown'}: ${clip(note.body, 1500)}`),
          );
          return lines.join('\n');
        },
      }),
    ];
  }
}
