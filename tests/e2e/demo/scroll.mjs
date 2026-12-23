// Demo: scroll a web page by voice, on this computer only. Needs LINK_TEST_MODEL.
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { drive, pause, speakToFile, until } from '../desktop.mjs';
import { launchLink, ONBOARDED } from '../launch.mjs';
import { openPage } from './browser.mjs';

const wav = speakToFile('Scroll down.');
const page = await openPage('/article');
const link = await launchLink({
  settings: ONBOARDED,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${wav}%noloop`,
  ],
});
try {
  cpSync(
    process.env.LINK_TEST_MODEL,
    join(link.profile, 'speech', 'moonshine-tiny-en-2026-02-27'),
    {
      recursive: true,
    },
  );
  const { pill, reach } = await drive(link);
  await pause(500);
  const box = await pill.getByRole('button', { name: 'Hold to talk' }).boundingBox();
  await pill.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await pill.mouse.down();
  await reach('Listening');
  await pause(3200);
  await pill.mouse.up();
  await until('scrolling', () => page.events.some((event) => event.scroll > 100), 12_000);
  await reach('Done');
  console.log(`scroll: a spoken command moved the page to ${page.events.at(-1).scroll} px`);
} catch (error) {
  console.error('Link showed:', await (await link.page('pill')).locator('main').innerText());
  throw error;
} finally {
  await link.close();
  await page.close();
}
