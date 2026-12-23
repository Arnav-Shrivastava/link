// Launches the built app, walks through onboarding and settings, and checks its security.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchLink } from './launch.mjs';
import { startMockOpenAi, TEST_KEY } from './mock-openai.mjs';

const openAi = await startMockOpenAi();
const link = await launchLink({ env: { LINK_OPENAI_BASE_URL: openAi.url } });
const shot = (page, name) => page.screenshot({ path: `artifacts/${name}.png` });

try {
  const settings = await link.page('settings');
  await settings.getByRole('heading', { name: 'Say it, see it, approve it' }).waitFor();

  const renderer = await settings.evaluate(() => ({
    node: typeof globalThis.require !== 'undefined' || typeof globalThis.process !== 'undefined',
    api: Object.keys(globalThis.link).sort(),
    csp: globalThis.document.querySelector('meta[http-equiv]')?.content ?? '',
  }));
  assert.equal(renderer.node, false, 'Node must not be reachable from a window');
  assert.deepEqual(renderer.api, ['on', 'request']);
  assert.match(renderer.csp, /default-src 'none'/);
  assert.doesNotMatch(renderer.csp, /unsafe/);

  // A window may only make the requests that belong to it.
  const refused = await settings.evaluate(() =>
    globalThis.link.request('task:decide', { id: 1, decision: 'approve' }).then(
      () => 'allowed',
      (error) => error.message,
    ),
  );
  assert.match(refused, /cannot do that/);
  await shot(settings, 'onboarding-1');

  const next = settings.getByRole('button', { name: 'Continue' });
  await next.click();
  if (await settings.getByRole('heading', { name: 'Give Link access' }).isVisible()) {
    await next.click();
  }
  await settings.getByRole('heading', { name: 'Connect your OpenAI account' }).waitFor();
  const keyInput = settings.getByLabel('Your OpenAI key', { exact: true });
  await keyInput.fill('wrong-key-0000');
  await settings.getByRole('button', { name: 'Check and save' }).click();
  await settings.getByText('OpenAI did not accept this key').waitFor();
  await shot(settings, 'onboarding-2');

  await keyInput.fill(TEST_KEY);
  await settings.getByRole('button', { name: 'Check and save' }).click();
  await settings.getByText('Key checked and saved.').waitFor();
  const stored = join(link.profile, 'openai-key.bin');
  assert.ok(existsSync(stored));
  assert.ok(!readFileSync(stored).includes(TEST_KEY), 'The key must be encrypted on disk');
  assert.ok(
    !JSON.stringify(
      await settings.evaluate(() => globalThis.link.request('settings:get')),
    ).includes(TEST_KEY),
  );

  await next.click();
  await settings.getByRole('heading', { name: 'Talk to Link' }).waitFor();
  await shot(settings, 'onboarding-3');
  await settings.getByRole('button', { name: 'Start using Link' }).click();

  const pill = await link.page('pill');
  await pill.getByPlaceholder('What should Link do?').waitFor();
  await pill.getByRole('button', { name: 'Settings' }).click();
  const reopened = await link.page('settings');
  await reopened.getByRole('navigation').waitFor();
  for (const name of ['Safety', 'Voice', 'Shortcuts', 'Appearance', 'OpenAI']) {
    await reopened.getByRole('button', { name, exact: true }).click();
    await reopened.getByRole('heading', { name, exact: true }).waitFor();
    await shot(reopened, `settings-${name.toLowerCase()}`);
  }
  await shot(pill, 'pill-idle');

  // A question from the chat page goes through the router to the model and back.
  const nav = reopened.getByRole('navigation', { name: 'Main' });
  openAi.replies.push({ say: 'Paris is the capital of France.' });
  await nav.getByRole('button', { name: 'Chat' }).click();
  await reopened.getByLabel('Message', { exact: true }).fill('What is the capital of France?');
  await reopened.getByLabel('Message', { exact: true }).press('Enter');
  await reopened.getByText('Paris is the capital of France.').waitFor();
  await shot(reopened, 'chat');
  assert.equal(openAi.requests.at(-1).store, false);
  await nav.getByRole('button', { name: 'Activity' }).click();
  await reopened.getByText('What is the capital of France?').waitFor();
  assert.ok(
    !readFileSync(join(link.profile, 'link.db')).includes('capital of France'),
    'Saved data must be encrypted on disk',
  );

  assert.deepEqual(link.problems, []);
  console.log('Smoke test passed. Screenshots are in artifacts/.');
} finally {
  await link.close();
  await openAi.close();
}
