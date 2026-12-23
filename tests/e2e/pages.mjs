// Uses the main window of the built app the way a person would, with a stand-in for OpenAI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { elevated, expectRefusal, launchLink, ONBOARDED } from './launch.mjs';
import { startMockOpenAi, TEST_KEY } from './mock-openai.mjs';

const openAi = await startMockOpenAi();
const link = await launchLink({
  env: { LINK_OPENAI_BASE_URL: openAi.url },
  settings: { ...ONBOARDED, hotkey: 'F21', voiceHotkey: 'F22' },
});
const shot = (page, name) => page.screenshot({ path: `artifacts/${name}.png` });

try {
  const pill = await link.page('pill');
  await pill.getByRole('button', { name: 'Settings' }).click();
  const main = await link.page('settings');
  await main.getByRole('navigation').waitFor();
  await main.evaluate((key) => globalThis.link.request('key:save', key), TEST_KEY);

  // A question from the chat page goes through the router to the model and back.
  const nav = main.getByRole('navigation', { name: 'Main' });
  openAi.replies.push({ say: 'Paris is the capital of France.' });
  await nav.getByRole('button', { name: 'Chat' }).click();
  await main.getByLabel('Message', { exact: true }).fill('What is the capital of France?');
  await main.getByLabel('Message', { exact: true }).press('Enter');
  if (elevated) await expectRefusal(pill);
  else await runTasks();
  await nav.getByRole('button', { name: 'Memory' }).click();
  await main.getByLabel('New memory').fill('My password is hunter2');
  await main.getByRole('button', { name: 'Remember' }).click();
  await main.getByText('Link does not remember passwords or codes').waitFor();
  await main.getByLabel('New memory').fill('I like short replies');
  await main.getByRole('button', { name: 'Remember' }).click();
  await main.getByText('I like short replies').waitFor();
  await shot(main, 'memory');
  await nav.getByRole('button', { name: 'Activity' }).click();
  await main.getByText('What is the capital of France?').waitFor();
  assert.ok(
    !readFileSync(join(link.profile, 'link.db')).includes('capital of France'),
    'Saved data must be encrypted on disk',
  );

  async function runTasks() {
    await main.getByText('Paris is the capital of France.').waitFor();
    await shot(main, 'chat');
    assert.equal(openAi.requests.at(-1).store, false);

    // Commands that need no model. The timer really runs out and the reminder is really stored.
    const spent = openAi.requests.length;
    await main.getByLabel('Message', { exact: true }).fill('timer 1 second');
    await main.getByLabel('Message', { exact: true }).press('Enter');
    await pill.getByText('Done. The timer runs for 1 second.').waitFor();
    await main
      .getByLabel('Message', { exact: true })
      .fill('remind me to water the plants tomorrow at 9');
    await main.getByLabel('Message', { exact: true }).press('Enter');
    await pill.getByText(/Link will remind you on/).waitFor();
    assert.equal(openAi.requests.length, spent, 'Clear commands must not call the model');
    await nav.getByRole('button', { name: 'Home' }).click();
    await main.getByText('Water the plants').waitFor();
    await main.getByText('No timers.').waitFor();
    await shot(main, 'home');
  }

  assert.deepEqual(link.problems, []);
  console.log('Pages test passed.');
} finally {
  await link.close();
  await openAi.close();
}
