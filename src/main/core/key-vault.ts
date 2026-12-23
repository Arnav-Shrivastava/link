import { existsSync, readFileSync, rmSync } from 'node:fs';
import { writeFileAtomic } from './json-file';

/** The part of Electron's `safeStorage` that the vault needs. */
export interface Encryption {
  isAvailable(): boolean;
  encrypt(text: string): Promise<Buffer>;
  decrypt(data: Buffer): Promise<string>;
}

/** Holds the OpenAI key on disk, encrypted by the operating system. Main process only. */
export class KeyVault {
  constructor(
    private readonly path: string,
    private readonly encryption: Encryption,
  ) {}

  hasKey(): boolean {
    return existsSync(this.path);
  }

  async save(key: string): Promise<void> {
    if (!this.encryption.isAvailable()) {
      throw new Error('Secure storage is not available, so the key was not saved.');
    }
    writeFileAtomic(this.path, await this.encryption.encrypt(key));
  }

  async read(): Promise<string | null> {
    if (!this.hasKey()) return null;
    try {
      return await this.encryption.decrypt(readFileSync(this.path));
    } catch {
      return null;
    }
  }

  delete(): void {
    rmSync(this.path, { force: true });
  }
}
