import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import electronPath from 'electron';
import { _electron as electron } from 'playwright-core';

/**
 * GitHub's Windows machines run as administrator, and there Link must refuse every task. Tests check
 * that refusal instead of the steps that need a task.
 */
export const elevated = (() => {
  if (process.platform !== 'win32') return false;
  try {
    execFileSync('fltmc', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

export async function expectRefusal(pill) {
  await pill.getByText('Link does not work as administrator.').waitFor();
  console.log('This is an administrator account: Link refused the task, as it should.');
}

/** Starts the built app with a throwaway profile. */
export async function launchLink({ env = {}, args = [], settings } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'link-e2e-'));
  if (settings) writeFileSync(join(profile, 'settings.json'), JSON.stringify(settings));
  const app = await electron.launch({
    executablePath: electronPath,
    args: ['.', ...args],
    env: { ...process.env, ...env, LINK_USER_DATA_DIR: profile },
    timeout: 30_000,
  });
  const problems = [];
  const watch = (page) => {
    // Everything here is local, so a longer wait only delays a failure.
    page.setDefaultTimeout(6000);
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
  };
  app.windows().forEach(watch);
  app.on('window', watch);
  mkdirSync('artifacts', { recursive: true });

  return {
    app,
    profile,
    problems,
    async page(role) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const found = app.windows().find((page) => page.url().endsWith(`/${role}.html`));
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(`The ${role} window did not open`);
    },
    async close() {
      // Windows hide instead of closing, so ask the app to quit.
      await app.evaluate(({ app: main }) => main.quit()).catch(() => undefined);
      await app.close().catch(() => undefined);
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

export const ONBOARDED = {
  version: 1,
  onboarded: true,
  mode: 'approve_all',
  model: 'gpt-6.1-terra',
  stepLimit: 25,
  tokenBudget: 200000,
  hotkey: null,
  voiceHotkey: null,
  theme: 'dark',
  speechEngine: 'local',
  blockedApps: [],
};
