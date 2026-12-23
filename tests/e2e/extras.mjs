// Routines, project checks, extensions and spoken answers in the built app. The commands, the MCP
// server and the system voice are real. OpenAI is a stand-in.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { elevated, launchLink, ONBOARDED } from './launch.mjs';
import { startMockOpenAi, TEST_KEY } from './mock-openai.mjs';

const work = mkdtempSync(join(tmpdir(), 'link-extras-'));
const project = join(work, 'calculator');
mkdirSync(project);
writeFileSync(
  join(project, 'package.json'),
  JSON.stringify({ scripts: { test: 'node -e "throw new Error(\'add is not a function\')"' } }),
);
const openAi = await startMockOpenAi();
const link = await launchLink({
  env: { LINK_OPENAI_BASE_URL: openAi.url },
  settings: { ...ONBOARDED, mode: 'approve_risky', hotkey: 'F17', voiceHotkey: 'F18' },
});
const shot = (page, name) => page.screenshot({ path: `artifacts/${name}.png` });

try {
  const pill = await link.page('pill');
  await pill.getByRole('button', { name: 'Settings' }).click();
  const main = await link.page('settings');
  const nav = main.getByRole('navigation', { name: 'Main' });
  const go = (name) => nav.getByRole('button', { name, exact: true }).click();
  const button = (name) => main.getByRole('button', { name, exact: true });
  await nav.waitFor();
  await main.evaluate((key) => globalThis.link.request('key:save', key), TEST_KEY);

  await go('Routines');
  await button('New routine').click();
  await main.getByLabel('Name', { exact: true }).fill('Study mode');
  await main.getByLabel('Step 1', { exact: true }).selectOption('focus');
  await button('Add a step').click();
  await main.getByLabel('Step 2', { exact: true }).selectOption('task');
  await main.getByLabel('Task', { exact: true }).fill('Tidy my notes');
  await shot(main, 'routine-editor');
  await button('Save').click();
  await main.getByText('Focus for 25 minutes, then Add "Tidy my notes"').waitFor();
  await shot(main, 'routines');

  await go('Integrations');
  await link.app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [picked] });
  }, project);
  await button('Add a project').click();
  await main.getByLabel('Command for calculator').fill('npm test & calc');
  await button('Approve command').click();
  await main.getByText(/Use a simple command/).waitFor();
  await main.getByLabel('Command for calculator').fill('npm test');
  await button('Approve command').click();
  await main.getByLabel('Stop allowing npm test').waitFor();

  await button('Add an extension').click();
  await button('Program on this computer').click();
  await main.getByLabel('Name', { exact: true }).fill('Words');
  // The form splits at spaces, so use a path without any.
  const server = resolve('tests/fixture/mcp-server.mjs');
  assert.ok(!server.includes(' '));
  await main.getByLabel('Command', { exact: true }).fill(`node ${server}`);
  await button('Add').click();
  await button('Turn on').click();
  await main.getByLabel(/^lookup Off/).check();
  await main.getByLabel(/^lookup Allowed/).waitFor();
  await main.getByText('Extensions', { exact: true }).scrollIntoViewIfNeeded();
  await shot(main, 'extensions');

  if (!elevated) await runTasks();

  async function runTasks() {
    const ask = (text, spoken = false) =>
      pill.evaluate((input) => globalThis.link.request('task:submit', input), {
        text,
        guide: false,
        spoken,
      });
    await go('Routines');
    await button('Start').click();
    await pill.getByText('Study mode is ready.').waitFor();
    await go('Home');
    await main.getByText('Tidy my notes').waitFor();
    await main.getByText('Focus', { exact: false }).first().waitFor();

    // A real failing command, approved by a click, whose output reaches the model.
    openAi.replies.push(
      { call: 'project_check', input: { project: 'calculator', command: 'npm test' } },
      (body) => ({
        say: JSON.stringify(body.input).includes('add is not a function')
          ? 'The test fails because add is not a function.'
          : 'The output did not arrive.',
      }),
    );
    await ask('Why do my tests fail?');
    await pill.getByRole('alertdialog').waitFor();
    await shot(pill, 'pill-check');
    await pill.getByRole('button', { name: 'Approve' }).click();
    await pill.getByText('The test fails because add is not a function.').waitFor({
      timeout: 15_000,
    });

    openAi.replies.push(
      (body) => ({
        call: body.tools.find((tool) => tool.name.includes('lookup')).name,
        input: { word: 'tide' },
      }),
      { say: 'Tide is a word.' },
    );
    await ask('Look up tide');
    await pill.getByRole('alertdialog').getByText('Run "lookup"').waitFor();
    await pill.getByRole('button', { name: 'Approve' }).click();
    await pill.getByText('Tide is a word.').waitFor();

    // Speech starts only for a spoken request, and Esc ends it at once.
    const speaking = () => pill.evaluate(() => globalThis.speechSynthesis.speaking);
    assert.equal(await speaking(), false);
    const voices = await pill.evaluate(
      () => globalThis.speechSynthesis.getVoices().filter((voice) => voice.localService).length,
    );
    if (voices === 0) {
      console.log('This computer has no local voice, so speech was not tested.');
      return;
    }
    openAi.replies.push({ say: 'The tide rises and falls twice a day. '.repeat(12) });
    await ask('Tell me about tides', true);
    const stop = pill.getByRole('button', { name: 'Stop reading aloud' });
    await stop.waitFor();
    await pill.waitForFunction(() => globalThis.speechSynthesis.speaking);
    await shot(pill, 'pill-speaking');
    const before = Date.now();
    await pill.getByLabel('Your request').press('Escape');
    await stop.waitFor({ state: 'detached' });
    assert.equal(await speaking(), false);
    console.log(`Esc silenced the answer in ${Date.now() - before} ms.`);
  }

  assert.deepEqual(link.problems, []);
  console.log('Extras test passed.');
} finally {
  await link.close();
  await openAi.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
