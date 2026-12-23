// Demo: draft an email in a web page and stop for approval before sending. Stand-in for OpenAI.
import assert from 'node:assert/strict';
import { drive, idOf, pause, powershell, until } from '../desktop.mjs';
import { launchLink, ONBOARDED } from '../launch.mjs';
import { startMockOpenAi, TEST_KEY } from '../mock-openai.mjs';
import { openPage } from './browser.mjs';

const TEXT = 'Hi Sam, the report is ready. Can you look at page two before Friday?';
const openAi = await startMockOpenAi();
const page = await openPage('/mail');
const link = await launchLink({ settings: ONBOARDED, env: { LINK_OPENAI_BASE_URL: openAi.url } });
const step = (action) => ({ note: '', action });
const type = (name, text) => (body) =>
  step({ type: 'type', target: idOf(body, 'edit', name), text });
try {
  const { pill, say, card, click, reach } = await drive(link);
  await pill.emulateMedia({ colorScheme: 'dark' });
  await pill.getByRole('button', { name: 'Settings' }).click();
  const settings = await link.page('settings');
  await settings.getByLabel('Your OpenAI key', { exact: true }).fill(TEST_KEY);
  await settings.getByRole('button', { name: 'Check and save' }).click();
  await settings.getByText('Key checked and saved.').waitFor();
  await settings.evaluate(() => globalThis.close());
  await pause(500);

  openAi.replies.push(
    { call: 'use_computer', input: {} },
    type('To', 'sam@example.com'),
    type('Subject', 'Report ready'),
    type('Message', TEXT),
    (body) => step({ type: 'click', target: idOf(body, 'button', 'Send') }),
    step({ type: 'done', summary: 'The email is ready in the window. I did not send it.' }),
  );
  const draft = () => page.events.findLast((event) => event.draft)?.draft ?? {};
  await say('Draft an email to Sam saying the report is ready');
  for (const [name, count, field, value] of [
    ['To', 15, 'to', 'sam@example.com'],
    ['Subject', 12, 'subject', 'Report ready'],
    ['Message', TEXT.length, 'message', TEXT],
  ]) {
    await card(`Type ${count} characters into "${name}"`);
    await click('Approve');
    await until(name, () => draft()[field] === value, 12_000);
  }
  await (await link.page('overlay')).emulateMedia({ colorScheme: 'dark' });
  await card('Click "Send"');
  await pause(700);
  if (process.env.LINK_DEMO_SHOT) {
    // For the website only: let this one picture include Link's own windows.
    await link.app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.setContentProtection(false);
    });
    await pause(400);
    powershell(`Add-Type -AssemblyName System.Drawing
Add-Type -Namespace L -Name D -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);'
[void][L.D]::SetProcessDpiAwarenessContext([IntPtr]-4)
$b = New-Object Drawing.Bitmap 1500, 940; $g = [Drawing.Graphics]::FromImage($b)
$g.CopyFromScreen(0, 0, 0, 0, $b.Size); $b.Save('${process.env.LINK_DEMO_SHOT}')`);
  }
  assert.ok(!page.events.some((event) => event.sent));
  await click('Skip');
  await reach('Done');
  await pause(300);
  assert.ok(!page.events.some((event) => event.sent), 'the email was sent');
  console.log('draft: wrote the email, stopped at Send, and nothing was sent');
} catch (error) {
  console.error('Link showed:', await (await link.page('pill')).locator('main').innerText());
  throw error;
} finally {
  await link.close();
  await openAi.close();
  await page.close();
}
