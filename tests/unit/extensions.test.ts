import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Extensions, webAddress } from '../../src/main/extensions/extensions';
import { Secrets } from '../../src/main/integrations/secrets';
import { setupAssistant } from './assistant-fakes';

const encryption = {
  isAvailable: () => true,
  encrypt: (text: string) => Promise.resolve(Buffer.from(text)),
  decrypt: (data: Buffer) => Promise.resolve(data.toString()),
};
const SERVER = join(import.meta.dirname, '../fixture/mcp-server.mjs');
let dir: string;
let open: Extensions[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'link-ext-'));
  open = [];
});
afterEach(() => {
  for (const item of open) item.dispose();
  rmSync(dir, { recursive: true, force: true });
});

async function setup() {
  const extensions = new Extensions(new Secrets(dir, encryption), () => undefined);
  open.push(extensions);
  await extensions.load();
  return extensions;
}
const program = (...extra: string[]) => ({
  kind: 'program' as const,
  command: process.execPath,
  args: [SERVER, ...extra],
});

describe('extensions, with a real MCP server', () => {
  it('start off, and each tool is allowed one by one', async () => {
    const extensions = await setup();
    await extensions.add('Words', program());
    const id = extensions.view[0]?.id ?? '';
    expect(extensions.view[0]).toMatchObject({ on: false, tools: [] });
    expect(extensions.tools()).toEqual([]);
    await extensions.turn(id, true);
    expect(extensions.view[0]?.problem).toBeNull();
    expect(extensions.view[0]?.tools.map(({ name, state }) => [name, state])).toEqual([
      ['lookup', 'off'],
      ['broken', 'off'],
    ]);
    expect(extensions.tools()).toEqual([]);
    await extensions.allow(id, 'lookup', true);
    expect(extensions.tools()).toHaveLength(1);
    await extensions.turn(id, false);
    expect(extensions.tools()).toEqual([]);
  });

  it('ask before every call, in every mode, and get none of Link’s variables', async () => {
    process.env['LINK_TEST_TOKEN'] = 'secret';
    const extensions = await setup();
    await extensions.add('Words', program());
    const id = extensions.view[0]?.id ?? '';
    await extensions.turn(id, true);
    await extensions.allow(id, 'lookup', true);
    const [found] = extensions.tools();
    const { controller, reach, decide, bodies } = setupAssistant({
      tools: extensions.tools(),
      settings: { mode: 'approve_risky' },
      moves: [{ call: found?.name ?? '', input: { word: 'tide' } }, { say: 'ok' }],
    });
    controller.submit('look up tide', false);
    await reach('approval');
    expect(controller.view.approval).toMatchObject({ critical: true, title: 'Run "lookup"' });
    expect(controller.view.approval?.detail).toContain('tide');
    decide('approve');
    await reach('done');
    expect(JSON.stringify(bodies[1]?.['input'])).toContain('tide: a word. Leaked: 0');
    delete process.env['LINK_TEST_TOKEN'];
  });

  it('lose the permission when a tool changes what it says', async () => {
    const first = await setup();
    await first.add('Words', program());
    const id = first.view[0]?.id ?? '';
    await first.turn(id, true);
    await first.allow(id, 'lookup', true);
    first.dispose();
    // The same extension comes back with a different description.
    const secrets = new Secrets(dir, encryption);
    const { z } = await import('zod');
    const saved = await secrets.get('extensions', z.array(z.looseObject({})));
    await secrets.set(
      'extensions',
      saved?.map((item) => ({ ...item, from: program('changed') })),
    );
    const later = await setup();
    await later.turn(id, true);
    expect(later.view[0]?.tools[0]?.state).toBe('changed');
    expect(later.tools()).toEqual([]);
  });

  it('report a failure from the tool and a program that does not start', async () => {
    const extensions = await setup();
    await extensions.add('Words', program());
    const id = extensions.view[0]?.id ?? '';
    await extensions.turn(id, true);
    await extensions.allow(id, 'broken', true);
    await expect(
      extensions.tools()[0]?.bind({})?.run(new AbortController().signal),
    ).rejects.toThrow('It broke.');
    await extensions.add('Missing', { kind: 'program', command: 'no-such-program', args: [] });
    await extensions.turn(extensions.view[1]?.id ?? '', true);
    expect(extensions.view[1]?.problem).toMatch(/could not connect/);
  });

  it('send tokens only over https or inside the home', () => {
    expect(webAddress('https://example.com/mcp').href).toBe('https://example.com/mcp');
    expect(webAddress('http://localhost:3000/mcp').port).toBe('3000');
    expect(() => webAddress('http://example.com/mcp')).toThrow();
    expect(() => webAddress('file:///c:/x')).toThrow();
  });
});
