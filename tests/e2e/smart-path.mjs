// Windows only. Runs the agent loop on a real window, with a stand-in for OpenAI.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { drive, idOf, openFixture, pause, pressKeys, until } from './desktop.mjs';
import { launchLink, ONBOARDED } from './launch.mjs';
import { startMockOpenAi, TEST_KEY } from './mock-openai.mjs';

const openAi = await startMockOpenAi();
const fixture = await openFixture();
const { lines } = fixture;
const link = await launchLink({
  settings: ONBOARDED,
  env: { LINK_OPENAI_BASE_URL: openAi.url },
});
const step = (action) => ({ note: '', action });

try {
  const { pill, say, card, click, shot, reach } = await drive(link);
  await say('put a greeting in the notes, then go back');
  await reach('Problem');
  assert.match(await pill.locator('main').innerText(), /Add your key in Settings/);

  await pill.getByRole('button', { name: 'Settings' }).click();
  const settings = await link.page('settings');
  await settings.getByLabel('Your OpenAI key', { exact: true }).fill(TEST_KEY);
  await settings.getByRole('button', { name: 'Check and save' }).click();
  await settings.getByText('Key checked and saved.').waitFor();
  await settings.evaluate(() => globalThis.close());

  openAi.replies.push(
    { call: 'use_computer', input: {} },
    (body) => step({ type: 'type', target: idOf(body, 'edit', 'Notes'), text: 'Good morning' }),
    (body) => step({ type: 'click', target: idOf(body, 'button', 'Back') }),
    (body) => step({ type: 'click', target: idOf(body, 'button', 'Send') }),
    step({ type: 'done', summary: 'The greeting is in the notes. I did not send it.' }),
  );
  await say('put a greeting in the notes, then go back');
  await card('Type 12 characters into "Notes"');
  await click('Approve');
  await until('typing', () => lines.includes('notes:Good morning'));
  await card('Click "Back"');
  await shot('pill-smart-approval');
  await click('Approve');
  await until('the click', () => lines.includes('clicked:Back'));
  await card('Click "Send"');
  await pill.getByText('This may send something to other people.').waitFor();
  await shot('pill-smart-send');
  await click('Skip');
  await reach('Done');
  await shot('pill-smart-done');
  assert.ok(!lines.includes('clicked:Send'));
  console.log('smart path: typed, clicked, and did not send without approval');

  const request = openAi.requests[1];
  const image = request.input.at(-1).content.find((part) => part.type === 'input_image');
  assert.match(image.image_url, /^data:image\/png;base64,/);
  writeFileSync(
    'artifacts/sent-to-model.png',
    Buffer.from(image.image_url.split(',')[1], 'base64'),
  );
  assert.equal(request.store, false);
  assert.ok(!JSON.stringify(openAi.requests).includes(TEST_KEY));
  assert.match(JSON.stringify(openAi.requests[4].input), /The user declined this step/);

  // Esc must stop a task that is in the middle of a wait.
  openAi.replies.push(
    { call: 'use_computer', input: {} },
    step({ type: 'wait', milliseconds: 9000 }),
  );
  await say('wait for a while and then look');
  await reach('Thinking');
  await pause(700);
  const started = Date.now();
  pressKeys(0x1b);
  await reach('Stopped', 3000);
  console.log(
    `Esc stopped a waiting task within ${Date.now() - started} ms, including the key press`,
  );
  assert.deepEqual(link.problems, []);
} catch (error) {
  console.error('Link showed:', await (await link.page('pill')).locator('main').innerText());
  console.error('Window reported:', lines.join(' | '));
  throw error;
} finally {
  await link.close();
  await openAi.close();
  fixture.close();
}
