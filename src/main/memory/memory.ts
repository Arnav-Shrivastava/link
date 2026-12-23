import { z } from 'zod';
import { MEMORY_KINDS, type Memory } from '../../shared/assistant';
import type { Handlers } from '../ui/ipc';
import { OK, outcomeOf } from '../assistant/feature';
import { newId, type Collection } from '../core/store';
import { tool } from '../tools/tool';
import { findSensitive } from './sensitive';

const LIMIT = 200;
const kind = z.enum(MEMORY_KINDS);

export const memorySchema = z.strictObject({
  id: z.string(),
  kind,
  text: z.string(),
  savedAt: z.string(),
});

/** What the user asked Link to remember. Only the user can add to it, with a click or a command. */
export class MemoryStore {
  constructor(
    private readonly items: Collection<Memory>,
    private readonly onChange: () => void,
  ) {}

  list(): Memory[] {
    return this.items.all().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  /** Lines for the model, newest first, within a sensible size. */
  lines(): string[] {
    return this.list()
      .slice(0, 80)
      .map((item) => `${item.kind}: ${item.text}`);
  }

  save(item: { id: string | null; kind: Memory['kind']; text: string }): Memory {
    const found = findSensitive(item.text);
    if (found) {
      throw new Error(`Link does not remember ${found}. Nothing was saved.`);
    }
    if (item.id && !this.items.get(item.id)) throw new Error('That memory no longer exists.');
    if (!item.id && this.items.all().length >= LIMIT) {
      throw new Error(`Link keeps up to ${LIMIT} memories. Delete some first.`);
    }
    const saved = this.items.put({
      id: item.id ?? newId(),
      kind: item.kind,
      text: item.text,
      savedAt: new Date().toISOString(),
    });
    this.onChange();
    return saved;
  }

  delete(id: string): void {
    this.items.delete(id);
    this.onChange();
  }

  clear(): void {
    this.items.clear();
    this.onChange();
  }
}

export function createMemory(
  items: Collection<Memory>,
  onChange: () => void,
  /** Asks where to save, and writes the file. */
  saveFile: (name: string, content: string) => Promise<void>,
) {
  const store = new MemoryStore(items, onChange);
  const text = z.string().min(1).max(500);
  const byText = (wanted: string) =>
    store.list().find((item) => item.text.toLowerCase() === wanted.toLowerCase());

  const tools = [
    tool({
      name: 'memory_save',
      description:
        'Remember a preference, person, project or routine, only when the user asks you to. Never passwords, keys, identity, financial or health details.',
      input: z.strictObject({ kind, text }),
      risk: 'write',
      memory: true,
      card: (input) => ({ title: 'Remember this', detail: input.text }),
      run: (input) => {
        store.save({ id: null, ...input });
        return Promise.resolve('Done. Link will remember that.');
      },
    }),
    tool({
      name: 'memory_forget',
      description: 'Forget one memory. Give its exact text, without the kind.',
      input: z.strictObject({ text }),
      risk: 'critical',
      reason: 'This deletes something Link remembers.',
      memory: true,
      card: (input) => ({ title: 'Forget this', detail: input.text }),
      run: (input) => {
        const item = byText(input.text);
        if (!item) throw new Error('There is no memory with that text.');
        store.delete(item.id);
        return Promise.resolve('Done. Link has forgotten that.');
      },
    }),
  ];

  const handlers = {
    'memory:save': (item) =>
      outcomeOf(() => {
        store.save(item);
      }),
    'memory:delete': (id) => {
      store.delete(id);
      return OK;
    },
    'memory:clear': () => {
      store.clear();
      return OK;
    },
    'memory:export': () =>
      outcomeOf(() =>
        saveFile(
          'link-memories.json',
          JSON.stringify(
            store
              .list()
              .map((item) => ({ kind: item.kind, text: item.text, savedAt: item.savedAt })),
            null,
            2,
          ),
        ),
      ),
  } satisfies Partial<Handlers>;

  return { store, tools, handlers };
}
