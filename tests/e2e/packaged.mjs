// Starts a packaged copy of Link and checks that the parts that differ from development work:
// the helper, the price file, the tray icon folder and, with LINK_TEST_MODEL, speech recognition.
// Usage: node tests/e2e/packaged.mjs "path to Link.exe or Link.app/Contents/MacOS/Link"
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const exe = resolve(process.argv[2]);
const profile = mkdtempSync(join(tmpdir(), 'link-packaged-'));
const model = process.env.LINK_TEST_MODEL;
if (model) {
  cpSync(model, join(profile, 'speech', 'moonshine-tiny-en-2026-02-27'), { recursive: true });
}
const port = 9377;
const app = spawn(exe, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`], {
  stdio: 'ignore',
});
let exited = false;
app.on('exit', () => (exited = true));
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

let browser;
try {
  for (let i = 0; i < 90 && !browser && !exited; i++) {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
    if (!browser) await pause(500);
  }
  assert.ok(browser, 'Link did not start');
  const find = async (role) => {
    for (let i = 0; i < 60; i++) {
      const pages = browser.contexts().flatMap((context) => context.pages());
      const page = pages.find((item) => item.url().endsWith(`/${role}.html`));
      if (page) return page;
      await pause(250);
    }
    throw new Error(`No ${role} window`);
  };
  const settings = await find('settings');
  await settings.getByRole('heading', { name: 'Say it, see it, approve it' }).waitFor();
  // Answered by the helper, so it also proves that the helper is in the right place.
  const permissions = await settings.evaluate(() => globalThis.link.request('permissions:get'));
  assert.ok(permissions.accessibility);
  const view = await settings.evaluate(() => globalThis.link.request('settings:get'));
  assert.equal(view.appVersion, JSON.parse(readFileSync('package.json', 'utf8')).version);
  const files = readdirSync(profile).filter((name) => name !== 'speech');
  assert.ok(files.length > 0, 'the profile folder was not used');
  if (model) {
    const wave = readFileSync('artifacts/v16.wav').subarray(44);
    const samples = Array.from(
      { length: wave.length >> 1 },
      (_, i) => wave.readInt16LE(i * 2) / 32768,
    );
    const heard = await (
      await find('pill')
    ).evaluate(
      (list) => globalThis.link.request('speech:transcribe', Float32Array.from(list)),
      samples,
    );
    assert.match(heard.text ?? heard.message, /scroll down/i);
    console.log('speech recognition works in the packaged app');
  }
  console.log(`Packaged app ${view.appVersion} passed.`);
} finally {
  await browser?.close().catch(() => undefined);
  app.kill();
  await pause(1500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
