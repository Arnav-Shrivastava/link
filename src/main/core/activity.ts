import { z } from 'zod';
import type { ActivityEntry } from '../../shared/assistant';
import { redact } from './redact';
import { newId, type Collection } from './store';

const LIMIT = 500;

export const activitySchema = z.strictObject({
  id: z.string(),
  at: z.string(),
  kind: z.enum(['task', 'tool', 'background']),
  title: z.string(),
  outcome: z.string(),
  details: z.array(z.string()),
}) satisfies z.ZodType<ActivityEntry>;

/** What Link did, as text. Never screenshots, audio, message bodies or the text Link typed. */
export class ActivityLog {
  constructor(private readonly entries: Collection<ActivityEntry>) {}

  list(): ActivityEntry[] {
    return this.entries.all().sort((a, b) => b.at.localeCompare(a.at));
  }

  add(entry: Omit<ActivityEntry, 'id' | 'at'> & { at?: string }): void {
    this.entries.put({
      id: newId(),
      at: entry.at ?? new Date().toISOString(),
      kind: entry.kind,
      title: redact(entry.title).slice(0, 300),
      outcome: redact(entry.outcome).slice(0, 1000),
      details: entry.details.map((line) => redact(line).slice(0, 300)),
    });
    for (const old of this.list().slice(LIMIT)) this.entries.delete(old.id);
  }

  clear(): void {
    this.entries.clear();
  }
}
