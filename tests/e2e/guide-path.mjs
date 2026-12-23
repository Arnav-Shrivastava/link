// Windows only. Checks guide mode and the overlay on the real desktop, with a stand-in for OpenAI.
import assert from 'node:assert/strict';
import { drive, idOf, openFixture, pause, powershell, until } from './desktop.mjs';
import { launchLink, ONBOARDED } from './launch.mjs';
import { startMockOpenAi, TEST_KEY } from './mock-openai.mjs';

const openAi = await startMockOpenAi();
const fixture = await openFixture();
const { lines } = fixture;
const link = await launchLink({ settings: ONBOARDED, env: { LINK_OPENAI_BASE_URL: openAi.url } });
const step = (action) => ({ note: '', action });

/** Counts pixels in Link's accent color that a screen grab sees along the mark's left edge. */
const accentOnScreen = ({ x, y, height }) =>
  Number(
    powershell(`Add-Type -AssemblyName System.Drawing
Add-Type -Namespace L -Name D -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);'
[void][L.D]::SetProcessDpiAwarenessContext([IntPtr]-4)
$b = New-Object Drawing.Bitmap 12, ${height}
$g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen(${x - 4}, ${y}, 0, 0, $b.Size)
$n = 0; for ($i = 0; $i -lt 12; $i++) { for ($j = 0; $j -lt ${height}; $j++) { $p = $b.GetPixel($i, $j)
if ([Math]::Abs($p.R - 53) + [Math]::Abs($p.G - 201) + [Math]::Abs($p.B - 182) -lt 30) { $n++ } } }; $n`),
  );

try {
  const { pill, say, click, shot, reach } = await drive(link);
  await pill.getByRole('button', { name: 'Settings' }).click();
  const settings = await link.page('settings');
  await settings.getByLabel('Your OpenAI key', { exact: true }).fill(TEST_KEY);
  await settings.getByRole('button', { name: 'Check and save' }).click();
  await settings.getByText('Key checked and saved.').waitFor();
  await settings.evaluate(() => globalThis.close());

  const show = (role, name, shape, label) => (body) =>
    step({ type: 'annotate', target: idOf(body, role, name), shape, label });
  openAi.replies.push(
    show('button', 'Back', 'box', 'Click Back'),
    show('edit', 'Notes', 'arrow', 'Type your note here'),
    show('button', 'Send', 'circle', 'This one sends it'),
    (body) => step({ type: 'click', target: idOf(body, 'button', 'Send') }),
    step({ type: 'done', summary: 'That is everything.' }),
  );
  await say('show me how to write a note');
  await reach('Your turn');
  const overlay = await link.page('overlay');
  // Playwright pretends that the system is light unless told otherwise.
  await overlay.emulateMedia({ colorScheme: 'dark' });
  await overlay.getByText('Click Back').waitFor();
  await shot('pill-guide');
  await overlay.screenshot({ path: 'artifacts/overlay-box.png', omitBackground: true });

  const ring = await overlay.locator('.overlay-ring').evaluate((node) => {
    const { x, y, height } = node.getBoundingClientRect();
    const scale = globalThis.devicePixelRatio;
    return [x, y + 14, height - 28].map((value) => Math.round(value * scale));
  });
  const area = { x: ring[0], y: ring[1], height: ring[2] };
  assert.equal(accentOnScreen(area), 0, 'the overlay is visible in a screenshot');
  const protect = (on) =>
    link.app.evaluate(({ BrowserWindow }, value) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (window.webContents.getURL().endsWith('/overlay.html'))
          window.setContentProtection(value);
      }
    }, on);
  await protect(false);
  await pause(300);
  const visible = accentOnScreen(area);
  await protect(true);
  assert.ok(visible > 10, `control: the mark should be on the real screen, found ${visible}`);
  console.log(`overlay: hidden from screenshots (0 pixels), but on the screen (${visible} pixels)`);

  // The overlay lets this real click through, and guide mode notices the new screen.
  await click('Next step');
  await overlay.getByText('Type your note here').waitFor();
  await overlay.screenshot({ path: 'artifacts/overlay-arrow.png', omitBackground: true });
  await click('Next step');
  await overlay.getByText('This one sends it').waitFor();
  await overlay.screenshot({ path: 'artifacts/overlay-circle.png', omitBackground: true });
  await click('Next step');
  await reach('Done');
  await until(
    'the overlay to close',
    async () => (await overlay.locator('.overlay-ring').count()) === 0,
  );
  assert.deepEqual(
    lines.filter((line) => line !== 'ready'),
    [],
    'guide mode touched the window',
  );
  assert.match(JSON.stringify(openAi.requests.at(-1).input), /not a valid step/);
  console.log('guide mode: three marks shown, a click from the model refused, nothing touched');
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
