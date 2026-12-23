import { join } from 'node:path';
import type { z } from 'zod';
import { KeyVault, type Encryption } from '../core/key-vault';

/** Tokens and client secrets, one encrypted file each. Main process only, never logged. */
export class Secrets {
  readonly #cache = new Map<string, unknown>();

  constructor(
    private readonly folder: string,
    private readonly encryption: Encryption,
  ) {}

  #vault(name: string): KeyVault {
    return new KeyVault(join(this.folder, `${name}.bin`), this.encryption);
  }

  async get<T>(name: string, schema: z.ZodType<T>): Promise<T | null> {
    if (!this.#cache.has(name)) {
      const text = await this.#vault(name).read();
      if (text === null) return null;
      this.#cache.set(name, JSON.parse(text));
    }
    return schema.safeParse(this.#cache.get(name)).data ?? null;
  }

  async set(name: string, value: unknown): Promise<void> {
    await this.#vault(name).save(JSON.stringify(value));
    this.#cache.set(name, value);
  }

  delete(name: string): void {
    this.#vault(name).delete();
    this.#cache.delete(name);
  }
}
