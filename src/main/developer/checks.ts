import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';
import type { ProjectView } from '../../shared/assistant';
import { OK, outcomeOf } from '../assistant/feature';
import { newId, type Collection, type Store } from '../core/store';
import type { CommandResult } from '../platform/run-command';
import { tool } from '../tools/tool';
import type { Handlers } from '../ui/ipc';

const commandSchema = z.strictObject({
  id: z.string(),
  command: z.string(),
  /** What the command meant when the user approved it. */
  meaning: z.string(),
});
const projectSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  commands: z.array(commandSchema),
});
type Project = z.infer<typeof projectSchema>;

/** Plain words only: no quotes, pipes, variables or redirection for a shell to act on. */
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9._:/=@+-]*( [A-Za-z0-9._:/=@+-]+)*$/;
const TIMEOUT_MS = 5 * 60_000;

const words = (command: string) => command.split(' ');

function scripts(folder: string): Record<string, string> {
  try {
    const text = readFileSync(join(folder, 'package.json'), 'utf8');
    return z.object({ scripts: z.record(z.string(), z.string()) }).parse(JSON.parse(text)).scripts;
  } catch {
    return {};
  }
}

/** The text behind `npm run check`, with its pre and post steps. Empty for other programs. */
export function meaningOf(command: string, folder: string): string {
  const [program, first, second] = words(command);
  if (!['npm', 'pnpm', 'yarn', 'bun'].includes(program ?? '')) return '';
  const name = first === 'run' ? second : first;
  if (!name) return '';
  const all = scripts(folder);
  return [`pre${name}`, name, `post${name}`]
    .flatMap((key) => (all[key] ? [`${key}: ${all[key]}`] : []))
    .join('\n');
}

export interface ChecksOptions {
  store: Store;
  onChange: () => void;
  pickFolder: () => Promise<string | null>;
  run: (
    words: readonly string[],
    folder: string,
    signal: AbortSignal,
    timeoutMs: number,
  ) => Promise<CommandResult>;
}

/** Project commands that the user approved one by one. Link cannot run any other. */
export function createChecks({ store, onChange, pickFolder, run }: ChecksOptions) {
  const projects: Collection<Project> = store.collection('projects', projectSchema);
  const view = (): ProjectView[] =>
    projects.all().map(({ id, name, path, commands }) => ({
      id,
      name,
      path,
      commands: commands.map((item) => ({
        id: item.id,
        command: item.command,
        changed: item.meaning !== meaningOf(item.command, path),
      })),
      suggestions: Object.keys(scripts(path))
        .map((name) => `npm run ${name}`)
        .filter((text) => PLAIN.test(text) && !commands.some((item) => item.command === text))
        .slice(0, 30),
    }));

  const find = (name: string, command: string) => {
    const project = projects.all().find((item) => item.name === name);
    const approved = project?.commands.find((item) => item.command === command);
    if (!project || !approved) throw new Error('You have not approved that command.');
    if (!existsSync(project.path)) throw new Error('That project folder is gone.');
    const meaning = meaningOf(command, project.path);
    if (meaning !== approved.meaning) {
      throw new Error(
        `"${command}" has changed since you approved it. Approve it again in Integrations.`,
      );
    }
    return { project, meaning };
  };

  const tools = () => {
    const known = projects.all().filter((project) => project.commands.length > 0);
    if (known.length === 0) return [];
    const list = known
      .map((item) => `${item.name}: ${item.commands.map(({ command }) => command).join(', ')}`)
      .join('; ');
    return [
      tool({
        name: 'project_check',
        description: `Run a project command that the user approved, and read what it prints. Use it to find and explain errors. Approved: ${list}.`,
        input: z.strictObject({
          project: z.string().min(1).max(200),
          command: z.string().min(1).max(200),
        }),
        risk: 'critical',
        reason: 'This runs a command on your computer.',
        untrusted: true,
        egress: true,
        card: (input) => {
          const { project, meaning } = find(input.project, input.command);
          return {
            title: `Run "${input.command}"`,
            detail: [`Folder: ${project.path}`, meaning].filter(Boolean).join('\n'),
            app: project.name,
          };
        },
        run: async (input, signal) => {
          const { project } = find(input.project, input.command);
          const { code, output } = await run(
            words(input.command),
            project.path,
            signal,
            TIMEOUT_MS,
          );
          return `Exit code ${code ?? 'none'} (${code === 0 ? 'passed' : 'failed'})\n${output}`;
        },
      }),
    ];
  };

  const handlers = {
    'project:add': () =>
      outcomeOf(async () => {
        const picked = await pickFolder();
        if (!picked) return;
        const path = realpathSync(picked);
        const all = projects.all();
        if (all.some((item) => item.path === path)) return;
        let name = basename(path);
        for (let count = 2; all.some((item) => item.name === name); count++) {
          name = `${basename(path)} ${count}`;
        }
        projects.put({ id: newId(), name, path, commands: [] });
        onChange();
      }),
    'project:remove': (id) => {
      projects.delete(id);
      onChange();
      return OK;
    },
    'project:approve': ({ projectId, command }) =>
      outcomeOf(() => {
        const project = projects.get(projectId);
        if (!project) throw new Error('That project is gone.');
        if (!PLAIN.test(command)) {
          throw new Error(
            'Use a simple command, such as npm test. Quotes, pipes and & do not work.',
          );
        }
        const rest = project.commands.filter((item) => item.command !== command);
        const approved = { id: newId(), command, meaning: meaningOf(command, project.path) };
        projects.put({ ...project, commands: [...rest, approved] });
        onChange();
      }),
    'project:revoke': ({ projectId, commandId }) => {
      const project = projects.get(projectId);
      if (project) {
        const commands = project.commands.filter((item) => item.id !== commandId);
        projects.put({ ...project, commands });
        onChange();
      }
      return OK;
    },
  } satisfies Partial<Handlers>;

  return { tools, view, handlers };
}
