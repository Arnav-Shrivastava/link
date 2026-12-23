// Launches the built app with a throwaway profile and checks its security settings.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import electronPath from 'electron';
import { _electron as electron } from 'playwright-core';

const profile = mkdtempSync(join(tmpdir(), 'link-smoke-'));
const app = await electron.launch({
  executablePath: electronPath,
  args: ['.'],
  env: { ...process.env, LINK_USER_DATA_DIR: profile },
  timeout: 30_000,
});

try {
  const page = await app.firstWindow();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.getByRole('heading', { name: 'Link' }).waitFor({ timeout: 10_000 });

  const renderer = await page.evaluate(() => ({
    node: typeof globalThis.require !== 'undefined' || typeof globalThis.process !== 'undefined',
    api: Object.keys(globalThis.link ?? {}),
    csp:
      globalThis.document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content ??
      '',
  }));
  assert.equal(renderer.node, false, 'Node must not be reachable from the renderer');
  assert.deepEqual(renderer.api, ['apiVersion']);
  assert.match(renderer.csp, /default-src 'none'/);
  assert.doesNotMatch(renderer.csp, /unsafe-eval|script-src[^;]*unsafe-inline/);

  const userData = await app.evaluate(({ app: main }) => main.getPath('userData'));
  assert.equal(userData, profile);

  mkdirSync('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/smoke.png' });
  assert.deepEqual(problems, []);
  console.log('Smoke test passed. Screenshot: artifacts/smoke.png');
} finally {
  await app.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
