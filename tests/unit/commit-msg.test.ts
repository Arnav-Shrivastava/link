import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'link-hook-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function runHook(message: string): number | null {
  const file = join(dir, 'message.txt');
  writeFileSync(file, message);
  return spawnSync('sh', ['.githooks/commit-msg', file]).status;
}

describe('commit-msg hook', () => {
  it('accepts a normal message', () => {
    expect(runHook('feat: add the command pill\n\nExplain why.\n')).toBe(0);
  });

  it.each([
    'Co-Authored-By: Someone <a@example.com>',
    'co-authored-by: Someone <a@example.com>',
    'Claude-Session: https://example.com',
    'Generated with [Claude Code](https://example.com)',
  ])('rejects "%s"', (line) => {
    expect(runHook(`feat: x\n\n${line}\n`)).toBe(1);
  });
});
