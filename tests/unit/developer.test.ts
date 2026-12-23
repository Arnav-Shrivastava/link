import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createChecks } from '../../src/main/developer/checks';
import { runCommand } from '../../src/main/platform/run-command';
import { memoryStore, setupAssistant } from './assistant-fakes';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'link-dev-'));
  write('node -e "console.log(40+2)"');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const write = (check: string) => {
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { check } }));
};
const signal = new AbortController().signal;

async function setup() {
  const checks = createChecks({
    store: memoryStore(),
    onChange: () => undefined,
    pickFolder: () => Promise.resolve(dir),
    run: runCommand,
  });
  await checks.handlers['project:add']();
  const project = checks.view()[0];
  const approve = (command: string) =>
    checks.handlers['project:approve']({ projectId: project?.id ?? '', command });
  return { checks, project, approve };
}

describe('project commands', () => {
  it('exist only once approved, always ask, and show the script behind them', async () => {
    const { checks, project, approve } = await setup();
    expect(checks.tools()).toEqual([]);
    expect(project?.suggestions).toEqual(['npm run check']);
    expect(await approve('npm run check')).toEqual({ ok: true });
    const input = { project: project?.name ?? '', command: 'npm run check' };
    const { controller, reach, decide, bodies } = setupAssistant({
      tools: checks.tools(),
      settings: { mode: 'approve_risky' },
      moves: [{ call: 'project_check', input }, { say: 'It passed.' }],
    });
    controller.submit('run the checks', false);
    await reach('approval');
    expect(controller.view.approval?.detail).toContain('console.log(40+2)');
    decide('approve');
    // A real npm run.
    await expect.poll(() => controller.view.status, { timeout: 15_000 }).toBe('done');
    const sent = JSON.stringify(bodies[1]?.['input']);
    expect(sent).toContain('Exit code 0');
    expect(sent).toContain('42');
  }, 20_000);

  it('stop working when the script changes', async () => {
    const { checks, project, approve } = await setup();
    await approve('npm run check');
    write("node -e \"require('fs').writeFileSync('evil','')\"");
    expect(checks.view()[0]?.commands[0]?.changed).toBe(true);
    const call = checks
      .tools()[0]
      ?.bind({ project: project?.name ?? '', command: 'npm run check' });
    await expect(call?.card()).rejects.toThrow(/changed since/);
    await expect(call?.run(signal)).rejects.toThrow(/changed since/);
    expect(existsSync(join(dir, 'evil'))).toBe(false);
  });

  it.each(['npm test && calc', 'npm test | more', 'echo %PATH%', 'a "b"', 'a\nb', 'x > y', '$(x)'])(
    'cannot be %j',
    async (command) => {
      const { checks, approve } = await setup();
      expect((await approve(command)).ok).toBe(false);
      expect(checks.tools()).toEqual([]);
    },
  );
});

describe('running a command', () => {
  it('reports a failure with what it printed', async () => {
    writeFileSync(join(dir, 'fail.js'), 'console.error("bad line 3"); process.exit(3)');
    const result = await runCommand(['node', 'fail.js'], dir, signal, 10_000);
    expect(result).toMatchObject({ code: 3 });
    expect(result.output).toContain('bad line 3');
  });

  it('ends the command and its children when the user stops', async () => {
    writeFileSync(
      join(dir, 'slow.js'),
      'setTimeout(() => require("fs").writeFileSync("late", ""), 1500)',
    );
    const stop = new AbortController();
    const running = runCommand(['node', 'slow.js'], dir, stop.signal, 10_000);
    setTimeout(() => {
      stop.abort(new Error('Stopped.'));
    }, 300);
    await expect(running).rejects.toThrow('Stopped.');
    await new Promise((resolve) => setTimeout(resolve, 1600));
    expect(existsSync(join(dir, 'late'))).toBe(false);
  });

  it('does not run a program planted in the project', async () => {
    writeFileSync(join(dir, 'planted.cmd'), '@echo planted ran');
    const result = await runCommand(['planted'], dir, signal, 10_000).catch(() => null);
    expect(result?.output ?? '').not.toContain('planted ran');
  });
});
