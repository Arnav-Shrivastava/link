import { rmSync } from 'node:fs';
import { z } from 'zod';
import type { HistoryEntry } from '../../shared/ipc';
import { readJson, writeFileAtomic } from './json-file';

const LIMIT = 100;
const entriesSchema = z.array(
  z.strictObject({
    at: z.string(),
    goal: z.string(),
    outcome: z.string(),
    actions: z.array(z.string()),
  }),
);

/** Text descriptions of past tasks. Never screenshots, audio or the text that Link typed. */
export class History {
  constructor(private readonly path: string) {}

  list(): HistoryEntry[] {
    const parsed = entriesSchema.safeParse(readJson(this.path));
    return parsed.success ? parsed.data : [];
  }

  add(entry: HistoryEntry): void {
    writeFileAtomic(this.path, JSON.stringify([entry, ...this.list()].slice(0, LIMIT), null, 2));
  }

  clear(): void {
    rmSync(this.path, { force: true });
  }
}
