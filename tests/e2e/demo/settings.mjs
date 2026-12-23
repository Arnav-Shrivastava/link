// Demo: guide mode in Windows Settings. The test plays the user and follows each step.
import assert from 'node:assert/strict';
import { drive, idOf, pause, powershell } from '../desktop.mjs';
import { launchLink, ONBOARDED } from '../launch.mjs';
import { startMockOpenAi, TEST_KEY } from '../mock-openai.mjs';

const openAi = await startMockOpenAi();
const link = await launchLink({ settings: ONBOARDED, env: { LINK_OPENAI_BASE_URL: openAi.url } });
const show = (role, name, label) => (body) => ({
  note: '',
  action: { type: 'annotate', target: idOf(body, role, name), shape: 'box', label },
});
try {
  const { pill, say, reach } = await drive(link);
  await pill.getByRole('button', { name: 'Settings' }).click();
  const settings = await link.page('settings');
  await settings.getByLabel('Your OpenAI key', { exact: true }).fill(TEST_KEY);
  await settings.getByRole('button', { name: 'Check and save' }).click();
  await settings.getByText('Key checked and saved.').waitFor();
  await settings.evaluate(() => globalThis.close());
  await say('open settings');
  await reach('Done');
  await pause(2500);

  openAi.replies.push(
    show('listitem', 'System[^"]*', 'Click System'),
    show('[a-z]+', '(Display|Scale)[^"]*', 'This is the display setting'),
    { note: '', action: { type: 'done', summary: 'You are in the display settings.' } },
  );
  await say('show me where the display scale setting is');
  await reach('Your turn');
  const overlay = await link.page('overlay');
  await overlay.getByText('Click System').waitFor();
  // The user goes there themselves, and guide mode notices.
  powershell('Start-Process ms-settings:display');
  await overlay.getByText('This is the display setting').waitFor({ timeout: 15_000 });
  await pill.getByRole('button', { name: 'Next step' }).click();
  await reach('Done');
  assert.equal(openAi.requests.length, 3);
  console.log('settings: guided from Settings to the display page, and noticed the new page alone');
} catch (error) {
  console.error('Link showed:', await (await link.page('pill')).locator('main').innerText());
  throw error;
} finally {
  await link.close();
  await openAi.close();
}
