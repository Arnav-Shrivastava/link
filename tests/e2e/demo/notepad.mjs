// Demo: "open notepad", then type a sentence. No AI is involved. Notepad reopens old tabs, so this
// works only in a new, empty tab, and never prints what is in the others.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { drive, pause, powershell, until } from '../desktop.mjs';
import { launchLink, ONBOARDED } from '../launch.mjs';

if (/notepad\.exe/i.test(execFileSync('tasklist', { encoding: 'utf8' }))) {
  console.log('notepad: skipped, because Notepad is already open');
  process.exit(0);
}
const SENTENCE = 'Link typed this sentence in Notepad.';
/** The title and the text of the Notepad window in front, read by Windows and not by Link. */
const read = () =>
  JSON.parse(
    powershell(`Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$p = Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { '{"title":null}'; exit }
$w = [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
$c = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Document)
$d = $w.FindFirst([Windows.Automation.TreeScope]::Descendants, $c); $t = ''
if ($d) { $x = $null; if ($d.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern, [ref]$x)) { $t = $x.DocumentRange.GetText(200) } }
@{ title = $p.MainWindowTitle; text = $t.Trim() } | ConvertTo-Json -Compress`),
  );

const link = await launchLink({ settings: ONBOARDED });
try {
  const { pill, say, status, reach } = await drive(link);
  const run = async (text, approve = false) => {
    await say(text);
    await until(text, async () => ['Done', 'Needs approval', 'Problem'].includes(await status()));
    if ((await status()) === 'Needs approval' && approve) {
      await pill.getByRole('button', { name: 'Approve' }).click();
    }
    await reach('Done');
  };
  await run('open notepad');
  await until('Notepad', () => read().title, 15_000);
  await pause(800);
  await run('press control n', true);
  await pause(800);
  const fresh = read();
  assert.ok(/^\*?Untitled/.test(fresh.title) && fresh.text === '', 'not an empty new tab');
  await run(`type ${SENTENCE}`, true);
  await pause(300);
  assert.equal(read().text, SENTENCE);
  console.log('notepad: opened it and typed the sentence');
  // Leave Notepad as it was: empty the tab, then close it.
  await run('select all');
  await run('press backspace', true);
  await pause(300);
  assert.equal(read().text, '');
  await run('close tab', true);
} catch (error) {
  console.error('Link showed:', await (await link.page('pill')).locator('main').innerText());
  throw error;
} finally {
  await link.close();
}
