// Windows only. Types and speaks real commands in Link, and checks a real window's reaction.
// Uses a synthetic voice, and the speech model from LINK_TEST_MODEL (a folder) if it is set.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { launchLink, ONBOARDED } from './launch.mjs';

const powershell = (...args) =>
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ...args]);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const wav = resolve('artifacts/voice.wav');
const speech = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><break time='1500ms'/>Scroll down.<break time='3s'/></speak>`;
powershell(
  `Add-Type -AssemblyName System.Speech; $v = New-Object Speech.Synthesis.SpeechSynthesizer; $v.SetOutputToWaveFile('${wav}'); $v.SpeakSsml('${speech.replaceAll("'", "''")}'); $v.Dispose()`,
);

const lines = [];
const fixture = spawn(
  'powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tests/fixture/window.ps1'],
  { windowsHide: true },
);
createInterface({ input: fixture.stdout }).on('line', (line) => lines.push(line));
const until = async (what, test, ms = 10_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) if (await test()) return;
  throw new Error(`Timed out: ${what}. Window reported: ${lines.join(' | ')}`);
};
await until('the test window', () => lines.includes('ready'), 20_000);

const link = await launchLink({
  settings: ONBOARDED,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${wav}%noloop`,
  ],
});
try {
  const model = process.env.LINK_TEST_MODEL;
  if (model) {
    cpSync(model, join(link.profile, 'speech', 'moonshine-tiny-en-2026-02-27'), {
      recursive: true,
    });
  }
  const pill = await link.page('pill');
  const input = pill.getByLabel('Your request');
  const status = () => pill.getByRole('status').innerText();
  const say = async (text) => {
    await input.fill(text);
    await input.press('Enter');
  };
  const rows = () => lines.filter((line) => line.startsWith('top:')).length;
  await pause(500);

  // The test window belongs to PowerShell, so Link must treat typing as a terminal command.
  await say('type hello there');
  await pill.getByText('This types into a terminal').waitFor();
  assert.ok(!lines.some((line) => line.startsWith('notes:')), 'Typed before approval');
  await pill.screenshot({ path: 'artifacts/pill-critical.png' });
  await pill.getByRole('button', { name: 'Approve' }).click();
  await until('typed text', () => lines.includes('notes:hello there'));
  await until('done', async () => (await status()) === 'Done');
  console.log('typed command: typed text into the window');

  let before = rows();
  await say('scroll down');
  await until('scrolling', () => rows() > before);
  console.log('typed command: scrolled the window');

  if (model) {
    await until('done', async () => (await status()) === 'Done');
    before = rows();
    await say('scroll up');
    await until('scrolled back', () => lines.at(-1) === 'top:0');
    before = rows();
    const button = await pill.getByRole('button', { name: 'Hold to talk' }).boundingBox();
    await pill.mouse.move(button.x + 10, button.y + 10);
    await pill.mouse.down();
    await until('listening', async () => (await status()) === 'Listening');
    await pause(3200);
    await pill.screenshot({ path: 'artifacts/pill-listening.png' });
    await pill.mouse.up();
    await until('voice scrolling', () => rows() > before, 15_000);
    console.log('voice command: heard "scroll down" and scrolled the window');
  }

  await say('press delete');
  await pill.getByRole('button', { name: 'Approve' }).waitFor();
  await pause(300);
  await pill.screenshot({ path: 'artifacts/pill-approval.png' });
  powershell('& tests/e2e/keys.ps1 -Keys 0x1B');
  await until('stopped', async () => (await status()) === 'Stopped');
  assert.ok(lines.includes('notes:hello there'));
  assert.ok(!lines.includes('notes:'), 'Nothing may be deleted without approval');
  await pill.screenshot({ path: 'artifacts/pill-stopped.png' });
  console.log('approval: a real Esc press stopped the task and nothing was deleted');
  assert.deepEqual(link.problems, []);
} catch (error) {
  // Say what Link itself was showing, which usually explains the failure.
  console.error('Link showed:', await (await link.page('pill')).locator('main').innerText());
  throw error;
} finally {
  await link.close();
  fixture.kill();
}
