import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { KeyVault } from './key-vault';

const MIGRATIONS: ((db: DatabaseSync) => void)[] = [
  (db) => {
    db.exec(
      'CREATE TABLE records (collection TEXT NOT NULL, id TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (collection, id)) WITHOUT ROWID',
    );
  },
];

const LOCKED = 'Link cannot unlock its saved data on this account. Nothing was changed or deleted.';

export const newId = (): string => randomUUID();

/** Reads the key that encrypts the store, or makes one the first time. */
export async function openDataKey(vault: KeyVault, storePath: string): Promise<Buffer> {
  if (!vault.hasKey()) {
    // A new key could not read old records, so never replace a lost one silently.
    if (existsSync(storePath)) throw new Error(LOCKED);
    await vault.save(randomBytes(32).toString('base64'));
  }
  const key = Buffer.from((await vault.read()) ?? '', 'base64');
  if (key.length !== 32) throw new Error(LOCKED);
  return key;
}

/** Records on disk, each encrypted. Only collection names and random IDs are readable. */
export class Store {
  readonly #db: DatabaseSync;

  constructor(
    path: string,
    private readonly key: Buffer,
    migrations = MIGRATIONS,
  ) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    try {
      this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON');
      this.#migrate(migrations);
    } catch (error) {
      // Otherwise the file stays locked.
      this.#db.close();
      throw error;
    }
  }

  #migrate(migrations: ((db: DatabaseSync) => void)[]): void {
    const row = this.#db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (row.user_version > migrations.length) {
      throw new Error('This data was saved by a newer version of Link. Update Link to open it.');
    }
    migrations.slice(row.user_version).forEach((migrate, index) => {
      this.#db.exec('BEGIN');
      try {
        migrate(this.#db);
        this.#db.exec(`PRAGMA user_version = ${row.user_version + index + 1}`);
        this.#db.exec('COMMIT');
      } catch (error) {
        this.#db.exec('ROLLBACK');
        throw error;
      }
    });
  }

  collection<T extends { id: string }>(name: string, schema: z.ZodType<T>): Collection<T> {
    return new Collection(this.#db, this.key, name, schema);
  }

  close(): void {
    this.#db.close();
  }
}

export class Collection<T extends { id: string }> {
  readonly #items = new Map<string, T>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly key: Buffer,
    private readonly name: string,
    private readonly schema: z.ZodType<T>,
  ) {
    const rows = db.prepare('SELECT id, data FROM records WHERE collection = ?').all(name);
    for (const row of rows as { id: string; data: Uint8Array }[]) {
      const item = this.#open(row.id, Buffer.from(row.data));
      if (item) this.#items.set(item.id, item);
    }
  }

  all(): T[] {
    return [...this.#items.values()];
  }

  get(id: string): T | null {
    return this.#items.get(id) ?? null;
  }

  put(item: T): T {
    const value = this.schema.parse(item);
    this.db
      .prepare('INSERT OR REPLACE INTO records (collection, id, data) VALUES (?, ?, ?)')
      .run(this.name, value.id, this.#seal(value.id, JSON.stringify(value)));
    this.#items.set(value.id, value);
    return value;
  }

  delete(id: string): boolean {
    this.db.prepare('DELETE FROM records WHERE collection = ? AND id = ?').run(this.name, id);
    return this.#items.delete(id);
  }

  clear(): void {
    this.db.prepare('DELETE FROM records WHERE collection = ?').run(this.name);
    this.#items.clear();
  }

  /** Binding the name and ID stops one record from being swapped for another. */
  #aad(id: string): Buffer {
    return Buffer.from(`${this.name}/${id}`);
  }

  #seal(id: string, text: string): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv).setAAD(this.#aad(id));
    const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }

  /** A damaged record is skipped, and stays on disk. */
  #open(id: string, data: Buffer): T | null {
    try {
      const cipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12))
        .setAAD(this.#aad(id))
        .setAuthTag(data.subarray(12, 28));
      const text = Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
      const parsed = this.schema.safeParse(JSON.parse(text.toString('utf8')));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
}
