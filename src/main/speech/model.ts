import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

interface ModelFile {
  name: string;
  size: number;
  sha256: string;
}

/** Moonshine Tiny (English, MIT license), pinned to one revision and checked by hash. */
export const MODEL = {
  folder: 'moonshine-tiny-en-2026-02-27',
  baseUrl:
    'https://huggingface.co/csukuangfj2/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27/resolve/d1e6c30921780b8508d04b492dfb3ce8a51605d4',
  files: [
    {
      name: 'encoder_model.ort',
      size: 13_281_600,
      sha256: '94e90a4654fc45cdfedb77c4c08e1739f48862998e58fada384b25118134f221',
    },
    {
      name: 'decoder_model_merged.ort',
      size: 30_412_256,
      sha256: 'cf524c4862d36e9e5ab032eddc73637efd822d70e868ac575cf1a46e1e4708a0',
    },
    {
      name: 'tokens.txt',
      size: 549_350,
      sha256: '2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049',
    },
  ] satisfies ModelFile[],
};

export const MODEL_BYTES = MODEL.files.reduce((sum, file) => sum + file.size, 0);

export class SpeechModelStore {
  constructor(
    private readonly folder: string,
    private readonly request: typeof fetch = fetch,
    private readonly model: typeof MODEL = MODEL,
  ) {}

  get path(): string {
    return join(this.folder, this.model.folder);
  }

  isInstalled(): boolean {
    return this.model.files.every((file) => {
      const path = join(this.path, file.name);
      return existsSync(path) && statSync(path).size === file.size;
    });
  }

  remove(): void {
    rmSync(this.path, { recursive: true, force: true });
  }

  /** Downloads to a temporary folder. The model appears only after every hash matches. */
  async install(onProgress: (fraction: number) => void): Promise<void> {
    const temporary = `${this.path}.part`;
    const total = this.model.files.reduce((sum, file) => sum + file.size, 0);
    let received = 0;
    rmSync(temporary, { recursive: true, force: true });
    mkdirSync(temporary, { recursive: true });
    try {
      for (const file of this.model.files) {
        await this.#download(file, join(temporary, file.name), (bytes) => {
          received += bytes;
          onProgress(Math.min(1, received / total));
        });
      }
      this.remove();
      renameSync(temporary, this.path);
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }

  async #download(file: ModelFile, path: string, onBytes: (count: number) => void): Promise<void> {
    const response = await this.request(`${this.model.baseUrl}/${file.name}`, {
      signal: AbortSignal.timeout(10 * 60_000),
    });
    if (!response.ok || !response.body) throw new Error('The speech download failed. Try again.');
    const hash = createHash('sha256');
    let size = 0;
    const check = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > file.size) {
          done(new Error('The speech download did not match its checksum, so it was deleted.'));
          return;
        }
        hash.update(chunk);
        onBytes(chunk.length);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), check, createWriteStream(path));
    if (size !== file.size || hash.digest('hex') !== file.sha256) {
      throw new Error('The speech download did not match its checksum, so it was deleted.');
    }
  }
}
