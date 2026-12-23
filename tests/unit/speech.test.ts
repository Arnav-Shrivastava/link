import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SpeechModelStore } from '../../src/main/speech/model';
import { toWav, transcribeWithOpenAi } from '../../src/main/speech/openai';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'link-speech-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const content = 'model data';
const model = {
  folder: 'm',
  baseUrl: 'https://example.com',
  files: [
    {
      name: 'a.bin',
      size: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    },
  ],
};
const serve = (body: string) => vi.fn<typeof fetch>(() => Promise.resolve(new Response(body)));

it('installs a model that matches its hash', async () => {
  const store = new SpeechModelStore(dir, serve(content), model);
  expect(store.isInstalled()).toBe(false);
  await store.install(() => undefined);
  expect(store.isInstalled()).toBe(true);
  store.remove();
  expect(store.isInstalled()).toBe(false);
});

it.each(['model dat!', 'short', 'much longer than expected'])(
  'deletes a download that does not match: %s',
  async (body) => {
    const store = new SpeechModelStore(dir, serve(body), model);
    await expect(store.install(() => undefined)).rejects.toThrow(/checksum/);
    expect(store.isInstalled()).toBe(false);
    expect(existsSync(`${store.path}.part`)).toBe(false);
  },
);

it('sends a valid WAV file to OpenAI', async () => {
  const wav = toWav(new Float32Array([0, 1, -1]));
  expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
  expect([wav.readInt16LE(44), wav.readInt16LE(46), wav.readInt16LE(48)]).toEqual([
    0, 32_767, -32_767,
  ]);
  const request = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ text: ' hi ' })));
  expect(await transcribeWithOpenAi('https://x', 'k', new Float32Array(10), request)).toBe('hi');
  const form = request.mock.calls[0]?.[1]?.body as FormData;
  expect(form.get('model')).toBe('gpt-transcribe');
});
