import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyVault } from '../../src/main/core/key-vault';
import { checkKey } from '../../src/main/core/openai-key-check';
import { errorText, redact } from '../../src/main/core/redact';
import { SettingsStore } from '../../src/main/core/settings-store';
import { REQUESTS } from '../../src/shared/ipc';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'link-core-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const reverse = (text: string) => Buffer.from(text).reverse().toString();
const encryption = {
  isAvailable: () => true,
  encrypt: (text: string) => Promise.resolve(Buffer.from(reverse(text))),
  decrypt: (data: Buffer) => Promise.resolve(reverse(data.toString())),
};

describe('SettingsStore', () => {
  it('starts in the safest mode and keeps changes', () => {
    const path = join(dir, 'settings.json');
    const store = new SettingsStore(path);
    expect(store.current.mode).toBe('approve_all');
    store.update({ stepLimit: 5 });
    expect(new SettingsStore(path).current.stepLimit).toBe(5);
  });

  it.each(['not json', '{"version":1,"mode":"never_ask"}', '[]'])(
    'falls back to defaults for a bad file: %s',
    (content) => {
      const path = join(dir, 'settings.json');
      writeFileSync(path, content);
      expect(new SettingsStore(path).current).toEqual(DEFAULT_SETTINGS);
    },
  );

  it('refuses an invalid change', () => {
    const store = new SettingsStore(join(dir, 'settings.json'));
    expect(() => store.update({ stepLimit: 0 })).toThrow();
    expect(store.current.stepLimit).toBe(25);
  });
});

describe('KeyVault', () => {
  it('stores only the encrypted key', async () => {
    const path = join(dir, 'key.bin');
    const vault = new KeyVault(path, encryption);
    await vault.save('secret-value');
    expect(readFileSync(path, 'utf8')).not.toContain('secret-value');
    expect(await vault.read()).toBe('secret-value');
    vault.delete();
    expect(await vault.read()).toBeNull();
  });

  it('never falls back to plain text', async () => {
    const vault = new KeyVault(join(dir, 'key.bin'), { ...encryption, isAvailable: () => false });
    await expect(vault.save('secret-value')).rejects.toThrow(/not available/);
    expect(vault.hasKey()).toBe(false);
  });
});

describe('checkKey', () => {
  const reply = (status: number, body: unknown) =>
    vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));

  it('accepts a key that can use the chosen model', async () => {
    const request = reply(200, { data: [{ id: 'm' }] });
    expect(await checkKey('https://x/v1', 'k', 'm', request)).toEqual({ ok: true });
  });

  it('explains a missing model', async () => {
    const result = await checkKey('https://x/v1', 'k', 'other', reply(200, { data: [] }));
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).toContain('no access to other');
  });

  it('never repeats the key, even if the server does', async () => {
    const result = await checkKey(
      'https://x/v1',
      'my-secret',
      'm',
      reply(401, { error: { message: 'Bad key my-secret' } }),
    );
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('my-secret');
  });
});

describe('redact', () => {
  it('hides keys and bearer tokens', () => {
    const fake = ['sk', 'proj', 'abcdefghijkl'].join('-');
    expect(redact(`Key ${fake} failed`)).toBe('Key [key hidden] failed');
    expect(errorText(new Error('Authorization: Bearer abc.def'))).not.toContain('abc.def');
  });
});

describe('settings from an earlier version', () => {
  it('keep their values and gain the new defaults', () => {
    const path = join(dir, 'settings.json');
    const old: Partial<typeof DEFAULT_SETTINGS> = { ...DEFAULT_SETTINGS, blockedApps: ['Diary'] };
    delete old.dailyCapUsd;
    delete old.paused;
    writeFileSync(path, JSON.stringify(old));
    const { current } = new SettingsStore(path);
    expect(current.blockedApps).toEqual(['Diary']);
    expect(current.dailyCapUsd).toBe(1);
  });
});

describe('IPC table', () => {
  it('matches the names allowed by the preload script', () => {
    const preload = readFileSync('src/preload/index.ts', 'utf8');
    const listed = [...preload.matchAll(/'([a-z]+:[a-z]+)'/g)].map((match) => match[1]);
    expect(listed.sort()).toEqual(Object.keys(REQUESTS).sort());
  });

  it('lets only the pill approve, and gives the overlay nothing', () => {
    expect(REQUESTS['task:decide'].roles).toEqual(['pill']);
    const overlay = Object.values(REQUESTS).filter((rule) =>
      (rule.roles as readonly string[]).includes('overlay'),
    );
    expect(overlay).toEqual([]);
  });
});
