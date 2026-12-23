// Shared helpers for tests that use the real Windows desktop.
import { execFileSync, spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

const FLAGS = ['-NoProfile', '-ExecutionPolicy', 'Bypass'];
export const powershell = (command) =>
  execFileSync('powershell.exe', [...FLAGS, '-Command', command], { encoding: 'utf8' });
export const pressKeys = (...keys) =>
  powershell(`& tests/e2e/keys.ps1 -Keys ${keys.map((key) => `0x${key.toString(16)}`).join(',')}`);
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function until(what, test, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) if (await test()) return;
  throw new Error(`Timed out: ${what}`);
}

/** Opens the test window. `lines` collects what happens to it. */
export async function openFixture() {
  const lines = [];
  const child = spawn('powershell.exe', [...FLAGS, '-File', 'tests/fixture/window.ps1'], {
    windowsHide: true,
  });
  createInterface({ input: child.stdout }).on('line', (line) => lines.push(line));
  await until('the test window', () => lines.includes('ready'), 20_000);
  return { lines, close: () => child.kill() };
}

/** Typing, approving and reading status, the way a person would. */
export async function drive(link) {
  const pill = await link.page('pill');
  // The first start of the helper can be slow, for example while antivirus software scans it.
  pill.setDefaultTimeout(15_000);
  const input = pill.getByLabel('Your request');
  const status = () => pill.getByRole('status').innerText();
  return {
    pill,
    status,
    reach: (wanted, ms) => until(wanted, async () => (await status()) === wanted, ms),
    async say(text) {
      await input.fill(text);
      await input.press('Enter');
    },
    async card(title) {
      await pill.getByRole('heading', { name: title }).waitFor({ timeout: 15_000 });
    },
    click: (name) => pill.getByRole('button', { name, exact: true }).click(),
    async shot(name) {
      await pause(300);
      await pill.screenshot({ path: `artifacts/${name}.png` });
    },
  };
}

/** Finds an element's ID in the text that Link sent to the model. */
export function idOf(body, role, name) {
  const text = body.input
    .at(-1)
    .content.map((part) => part.text ?? '')
    .join('\n');
  const match = new RegExp(`^(\\d+) ${role} "${name}"`, 'm').exec(text);
  if (!match) throw new Error(`The model was not sent ${role} "${name}":\n${text}`);
  return { by: 'element', id: Number(match[1]) };
}

/** Records a synthetic voice, with silence around it, for Chromium's fake microphone. */
export function speakToFile(words) {
  const wav = resolve('artifacts/voice.wav');
  const speech = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><break time='1500ms'/>${words}<break time='3s'/></speak>`;
  powershell(
    `Add-Type -AssemblyName System.Speech; $v = New-Object Speech.Synthesis.SpeechSynthesizer; $v.SetOutputToWaveFile('${wav}'); $v.SpeakSsml('${speech.replaceAll("'", "''")}'); $v.Dispose()`,
  );
  return wav;
}
