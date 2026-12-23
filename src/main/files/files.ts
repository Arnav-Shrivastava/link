import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import type { FilesView } from '../../shared/assistant';
import { OK, outcomeOf } from '../assistant/feature';
import { newId, type Collection, type Store } from '../core/store';
import { tool } from '../tools/tool';
import type { Handlers } from '../ui/ipc';
import { extension, isSecret, refuseFolder, resolveInside, shortPath, type Folder } from './guard';

const folderSchema = z.strictObject({ id: z.string(), name: z.string(), path: z.string() });
const changeSchema = z.strictObject({
  id: z.string(),
  at: z.string(),
  moves: z.array(z.strictObject({ from: z.string(), to: z.string() })),
  /** Folders that Link made for this change. */
  made: z.array(z.string()),
});
type Change = z.infer<typeof changeSchema>;

const MAX_BYTES = 40_000_000;
const MAX_TEXT = 60_000;
const KEEP_CHANGES = 20;
const TEXT = new Set([
  ...['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.log'],
  ...['.yml', '.yaml', '.toml', '.ini', '.tex', '.srt', '.js', '.ts', '.tsx', '.jsx', '.py'],
  ...['.java', '.c', '.h', '.cpp', '.cs', '.go', '.rs', '.rb', '.php', '.swift', '.kt', '.sql'],
  ...['.css', '.sh', '.ps1', '.bat', '.r', '.ipynb'],
]);

export interface FilesOptions {
  store: Store;
  onChange: () => void;
  /** Lets the user pick a folder. Null if they cancel. */
  pickFolder: () => Promise<string | null>;
  /** Text of each page of a PDF. */
  readPdf: (data: Uint8Array) => Promise<string[]>;
  /** Link's own folders, which stay closed. */
  forbidden: readonly string[];
}

/** Renames and moves files inside the folders that the user picked. It has no way to delete one. */
export class Files {
  readonly #folders: Collection<Folder>;
  readonly #changes: Collection<Change>;

  constructor(private readonly options: FilesOptions) {
    this.#folders = options.store.collection('folders', folderSchema);
    this.#changes = options.store.collection('changes', changeSchema);
  }

  get folders(): Folder[] {
    return this.#folders.all().filter((folder) => existsSync(folder.path));
  }

  get view(): FilesView {
    const last = this.#last();
    return {
      folders: this.#folders.all(),
      lastChange: last && { at: last.at, count: last.moves.length },
    };
  }

  #last(): Change | null {
    return this.#changes.all().sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
  }

  add(picked: string): void {
    // Links are resolved once, here, so that later comparisons see one form of each path.
    const path = realpathSync(picked);
    const problem = refuseFolder(path, this.options.forbidden);
    if (problem) throw new Error(problem);
    if (this.#folders.all().some((folder) => folder.path === path)) return;
    const base = basename(path);
    const taken = (name: string) =>
      this.#folders.all().some((folder) => folder.name.toLowerCase() === name.toLowerCase());
    let name = base;
    for (let count = 2; taken(name); count++) name = `${base} ${count}`;
    this.#folders.put({ id: newId(), name, path });
    this.options.onChange();
  }

  remove(id: string): void {
    this.#folders.delete(id);
    this.options.onChange();
  }

  find(query: string, limit = 60): string[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found: { path: string; size: number; at: Date }[] = [];
    let seen = 0;
    const walk = (folder: Folder, path: string, depth: number) => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        if (++seen > 30_000) return;
        // Links are neither files nor folders here, so they are left out.
        if (isSecret(entry.name) || entry.name === 'node_modules') continue;
        const full = join(path, entry.name);
        try {
          if (entry.isDirectory() && depth < 8) walk(folder, full, depth + 1);
          else if (entry.isFile()) {
            const short = shortPath(folder, full);
            if (!words.every((word) => short.toLowerCase().includes(word))) continue;
            const { size, mtime } = lstatSync(full);
            found.push({ path: short, size, at: mtime });
          }
        } catch {
          // Not allowed to look inside. Leave it out.
        }
      }
    };
    for (const folder of this.folders) walk(folder, folder.path, 0);
    return found
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, limit)
      .map(
        ({ path, size, at }) =>
          `${path} (${size < 1e6 ? `${Math.ceil(size / 1000)} KB` : `${(size / 1e6).toFixed(1)} MB`}, ${at.toLocaleDateString()})`,
      );
  }

  async read(wanted: string): Promise<string> {
    const path = resolveInside(this.folders, wanted);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile()) throw new Error(`There is no file called "${wanted}".`);
    if (stat.size > MAX_BYTES) throw new Error('That file is too large to read.');
    if (extension(path) === '.pdf') {
      const pages = await this.options.readPdf(new Uint8Array(readFileSync(path)));
      const text = pages.map((page, index) => `[Page ${index + 1}]\n${page}`).join('\n\n');
      if (!pages.join('').trim()) throw new Error('This PDF has no text. It may be a scan.');
      return cut(text);
    }
    if (!TEXT.has(extension(path))) {
      throw new Error('Link can read text files and PDFs, not this kind of file.');
    }
    return cut(readFileSync(path, 'utf8'));
  }

  /** Checks every move before anything happens. */
  plan(moves: readonly { from: string; to: string }[]): Change['moves'] {
    const { folders } = this;
    const targets = new Set<string>();
    const sources = new Set<string>();
    return moves.map((move) => {
      const from = resolveInside(folders, move.from);
      const to = resolveInside(folders, move.to);
      if (!lstatSync(from, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`There is no file called "${move.from}".`);
      }
      // "photo.jpg" to "photo.exe" would change what opening it does.
      if (extension(from) !== extension(to)) throw new Error('Link does not change file types.');
      const key = to.toLowerCase();
      const onlyCase = from.toLowerCase() === key && from !== to;
      if ((existsSync(to) && !onlyCase) || targets.has(key)) {
        throw new Error(`"${move.to}" already exists. Link never replaces a file.`);
      }
      if (sources.has(from.toLowerCase())) throw new Error(`"${move.from}" is listed twice.`);
      targets.add(key);
      sources.add(from.toLowerCase());
      return { from, to };
    });
  }

  apply(moves: readonly { from: string; to: string }[]): number {
    const planned = this.plan(moves);
    const change: Change = { id: newId(), at: new Date().toISOString(), moves: [], made: [] };
    try {
      for (const { from, to } of planned) {
        makeFolders(dirname(to), change.made);
        renameSync(from, to);
        change.moves.push({ from, to });
      }
    } catch (error) {
      reverse(change);
      const code = error instanceof Error && 'code' in error ? error.code : null;
      throw new Error(
        code === 'EXDEV'
          ? 'Link cannot move files between drives. Nothing was changed.'
          : 'A file could not be moved. It may be open. Nothing was changed.',
        { cause: error },
      );
    }
    this.#changes.put(change);
    for (const old of this.#changes
      .all()
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(KEEP_CHANGES)) {
      this.#changes.delete(old.id);
    }
    this.options.onChange();
    return change.moves.length;
  }

  undo(): number {
    const change = this.#last();
    if (!change) throw new Error('There is nothing to undo.');
    for (const { from, to } of change.moves) {
      const gone = !existsSync(to);
      const taken = existsSync(from) && from.toLowerCase() !== to.toLowerCase();
      if (gone || taken) {
        throw new Error(`"${basename(to)}" has changed since, so nothing was undone.`);
      }
    }
    reverse(change);
    this.#changes.delete(change.id);
    this.options.onChange();
    return change.moves.length;
  }
}

const cut = (text: string) =>
  text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n[The rest was left out.]` : text;

function makeFolders(path: string, made: string[]): void {
  if (existsSync(path)) return;
  makeFolders(dirname(path), made);
  mkdirSync(path);
  made.push(path);
}

function reverse({ moves, made }: Change): void {
  for (const { from, to } of [...moves].reverse()) {
    makeFolders(dirname(from), []);
    renameSync(to, from);
  }
  for (const path of [...made].reverse()) {
    try {
      // Fails if anything is inside, which is what we want.
      rmdirSync(path);
    } catch {
      // Something else is in there now. Leave it.
    }
  }
}

export function createFiles(options: FilesOptions) {
  const files = new Files(options);
  const path = z.string().min(1).max(500);
  const moves = z
    .array(z.strictObject({ from: path, to: path }))
    .min(1)
    .max(100);

  const tools = () =>
    files.folders.length === 0
      ? []
      : [
          tool({
            name: 'files_find',
            description: `Find files by words in their name or folder, newest first. An empty query lists the newest files. The user's folders: ${files.folders.map((folder) => folder.name).join(', ')}.`,
            input: z.strictObject({ query: z.string().max(200) }),
            risk: 'read',
            // File names can come from downloads and archives.
            untrusted: true,
            card: ({ query }) => ({ title: `Look for files: ${query || 'newest'}` }),
            run: ({ query }) => Promise.resolve(files.find(query).join('\n') || 'No files match.'),
          }),
          tool({
            name: 'files_read',
            description: 'Read a text file or PDF, using a path from files_find.',
            input: z.strictObject({ path }),
            risk: 'read',
            untrusted: true,
            card: (input) => ({ title: `Read ${input.path}` }),
            run: (input) => files.read(input.path),
          }),
          tool({
            name: 'files_move',
            description:
              'Rename files or move them within the user’s folders, all in one step. Give full paths such as "Downloads/Invoices/may.pdf". New folders are created. It cannot delete or replace files.',
            input: z.strictObject({ moves }),
            risk: 'critical',
            reason: 'This moves or renames files. You can undo it.',
            card: (input) => {
              files.plan(input.moves);
              const { length } = input.moves;
              return {
                title: `Move or rename ${length} ${length === 1 ? 'file' : 'files'}`,
                detail: input.moves.map((move) => `${move.from}\n    to ${move.to}`).join('\n'),
              };
            },
            run: (input) => {
              const count = files.apply(input.moves);
              return Promise.resolve(
                `Done. ${count} ${count === 1 ? 'file' : 'files'} moved. This can be undone.`,
              );
            },
          }),
          tool({
            name: 'files_undo',
            description: 'Undo the last time Link moved or renamed files.',
            input: z.strictObject({}),
            risk: 'critical',
            reason: 'This moves files back.',
            card: () => ({ title: 'Undo the last file change' }),
            run: () => {
              const count = files.undo();
              return Promise.resolve(
                `Done. ${count} ${count === 1 ? 'file is' : 'files are'} back.`,
              );
            },
          }),
        ];

  const handlers = {
    'files:add': () =>
      outcomeOf(async () => {
        const picked = await options.pickFolder();
        if (picked) files.add(picked);
      }),
    'files:remove': (id) => {
      files.remove(id);
      return OK;
    },
    'files:undo': () => outcomeOf(() => files.undo()),
  } satisfies Partial<Handlers>;

  return { files, tools, handlers };
}
