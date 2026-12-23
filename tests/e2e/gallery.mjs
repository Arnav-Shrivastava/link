// Captures every screen in light and dark for review. The task states are samples, sent to the
// real windows; nothing is controlled.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makePdf } from '../fixture/pdf.mjs';
import { startServices } from '../fixture/services.mjs';
import { launchLink, ONBOARDED } from './launch.mjs';
import { startMockOpenAi, TEST_KEY } from './mock-openai.mjs';

const step = (id, icon, text, state = 'done') => ({ id, icon, text, state });
const base = {
  ...{ goal: 'x', message: null, steps: [], approval: null, guide: false, usage: null },
  ...{ sources: [], spoken: false },
};
const usage = { inputTokens: 6120, outputTokens: 214, estimatedUsd: 0.0072 };
const steps = [
  step(1, 'app', 'Open Mail'),
  step(2, 'click', 'Click "New message"'),
  step(3, 'type', 'Type 24 characters into "Subject"'),
];
const card = { id: 9, app: 'New message', detail: null, critical: false };
const STATES = {
  thinking: { status: 'thinking', steps, usage },
  approval: {
    status: 'approval',
    steps: [...steps, step(4, 'type', 'Type 61 characters into "Message"', 'running')],
    usage,
    approval: {
      ...card,
      title: 'Type 61 characters into "Message"',
      detail: 'Hi Sam, the report is attached. Let me know if anything is off.',
      reason: 'You approve every action.',
    },
  },
  email: {
    status: 'approval',
    steps: [step(1, 'tool', 'Read an email')],
    usage,
    approval: {
      ...card,
      app: 'Gmail',
      title: 'Send "Re: Lunch" to sam@example.com',
      detail: 'Hi Sam,\n\nFriday at 1 works for me. See you there.',
      reason:
        'This sends an email. It cannot be undone. This task has read content from other people, so check that you asked for this.',
      critical: true,
    },
  },
  critical: {
    status: 'approval',
    steps: [...steps, step(4, 'click', 'Click "Send"', 'running')],
    usage,
    approval: {
      ...card,
      title: 'Click "Send"',
      reason: 'This may send something to other people.',
      critical: true,
    },
  },
  asking: {
    status: 'asking',
    steps,
    usage,
    message: 'Which Sam should get this, Sam Lee or Sam Ortiz?',
  },
  guiding: {
    status: 'guiding',
    guide: true,
    usage,
    steps: [step(1, 'point', 'Click Display', 'running')],
  },
  paused: { status: 'paused', steps, usage, message: 'Paused because you moved the mouse.' },
  done: { status: 'done', steps, usage, message: 'The draft is ready. I did not send it.' },
  error: {
    status: 'error',
    steps: [...steps.slice(0, 1), step(5, 'click', 'Click "New message"', 'failed')],
    message: 'Link stopped because the same step failed twice. Nothing changed on the screen.',
  },
  long: {
    status: 'done',
    usage,
    steps: Array.from({ length: 14 }, (_, i) => step(i + 1, 'click', `Click "Item ${i + 1}"`)),
    message: 'A longer answer. '.repeat(40),
  },
};

const OVERLAY = {
  pointer: { x: 180, y: 90 },
  marks: [
    {
      shape: 'box',
      rect: { x: 100, y: 70, width: 160, height: 40 },
      label: 'Click Display',
      tone: 'accent',
    },
    {
      shape: 'circle',
      rect: { x: 380, y: 70, width: 44, height: 44 },
      label: 'Turn this on',
      tone: 'accent',
    },
    {
      shape: 'arrow',
      rect: { x: 540, y: 70, width: 120, height: 36 },
      label: 'Type here',
      tone: 'accent',
    },
    { shape: 'box', rect: { x: 760, y: 70, width: 90, height: 40 }, label: null, tone: 'warning' },
  ],
};

const work = mkdtempSync(join(tmpdir(), 'link-gallery-'));
const pdf = join(work, 'Oceans, chapter 3.pdf');
writeFileSync(
  pdf,
  makePdf([
    ['The Moon causes most of the tide on Earth.', 'Two high tides reach most coasts each day.'],
    ['A spring tide happens when the Sun and the Moon line up.'],
  ]),
);
const flashcard = (front, back, wrong, page, quote) => ({ front, back, wrong, page, quote });
const CARDS = [
  flashcard(
    'What causes most of the tide on Earth?',
    'The Moon',
    ['The wind', 'The Sun', 'Ocean currents'],
    1,
    'The Moon causes most of the tide on Earth',
  ),
  flashcard(
    'When does a spring tide happen?',
    'When the Sun and the Moon line up',
    ['Only in spring', 'At every sunset', 'When the wind is strong'],
    2,
    'A spring tide happens when the Sun and the Moon line up',
  ),
];
const day = (offset) => {
  const at = new Date(Date.now() + offset * 86_400_000);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
};

mkdirSync('artifacts/gallery', { recursive: true });
await Promise.all(['light', 'dark'].flatMap((theme) => [app(theme, false), app(theme, true)]));
rmSync(work, { recursive: true, force: true });

async function app(theme, onboarding) {
  // Several copies run at once, and each shortcut can belong to only one.
  const first = 13 + (theme === 'dark' ? 4 : 0) + (onboarding ? 2 : 0);
  const openAi = await startMockOpenAi();
  const services = await startServices();
  const link = await launchLink({
    env: { LINK_OPENAI_BASE_URL: openAi.url, LINK_TEST_SERVER: services.url },
    settings: {
      ...ONBOARDED,
      theme,
      onboarded: !onboarding,
      hotkey: `F${first}`,
      voiceHotkey: `F${first + 1}`,
    },
  });
  const save = (page, name) =>
    page.screenshot({ path: `artifacts/gallery/${name}-${theme}.png`, animations: 'disabled' });
  const settle = (page) => page.waitForTimeout(400);
  try {
    if (onboarding) {
      const page = await link.page('settings');
      await page.emulateMedia({ colorScheme: theme });
      for (let index = 1; ; index++) {
        await settle(page);
        await save(page, `onboarding-${index}`);
        const next = page.getByRole('button', { name: 'Continue' });
        if (!(await next.isVisible())) return;
        await next.click();
      }
    }
    const pill = await link.page('pill');
    await pill.emulateMedia({ colorScheme: theme });
    await settle(pill);
    await save(pill, 'pill-idle');
    const send = (page, event, value) =>
      link.app.evaluate(
        ({ BrowserWindow }, [suffix, name, data]) => {
          for (const window of BrowserWindow.getAllWindows()) {
            if (window.webContents.getURL().endsWith(suffix)) {
              window.webContents.send(`push:${name}`, data);
            }
          }
        },
        [page, event, value],
      );
    for (const [name, state] of Object.entries(STATES)) {
      await send('pill.html', 'task', { ...base, ...state });
      await settle(pill);
      await save(pill, `pill-${name}`);
    }
    await pill.getByRole('button', { name: 'Settings' }).click();
    const page = await link.page('settings');
    await page.emulateMedia({ colorScheme: theme });
    await fill(link, page, openAi, services);
    const nav = page.getByRole('navigation', { name: 'Main' });
    const open = (name) => nav.getByRole('button', { name, exact: true }).click();
    for (const name of [
      ...['Home', 'Chat', 'Memory', 'Study', 'Routines', 'Integrations', 'Activity'],
    ]) {
      await open(name);
      await settle(page);
      await save(page, `page-${name.toLowerCase()}`);
    }
    await open('Study');
    await page.getByRole('button', { name: 'Review 2' }).click();
    await page.getByRole('button', { name: 'Show answer' }).click();
    await save(page, 'page-study-card');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Quiz' }).click();
    await page.getByRole('button', { name: /^The Moon$|^When the Sun and the Moon/ }).click();
    await save(page, 'page-study-quiz');
    await open('Settings');
    for (const name of ['OpenAI', 'Safety', 'Planning', 'Voice', 'Shortcuts', 'Appearance']) {
      await page.getByRole('button', { name, exact: true }).click();
      await settle(page);
      await save(page, `settings-${name.toLowerCase()}`);
    }
    const url = page.url().replace('settings', 'overlay');
    await page.goto(url);
    await page.waitForTimeout(300);
    await send('overlay.html', 'overlay', OVERLAY);
    await settle(page);
    await save(page, 'overlay');
  } finally {
    await link.close();
    await openAi.close();
    await services.close();
  }
}

/** Fills the pages through the app itself, so that they show what a user would see. */
async function fill(link, page, openAi, services) {
  const ask = async (name, input) => {
    const result = await page.evaluate(
      ([request, value]) => globalThis.link.request(request, value),
      [name, input],
    );
    if (result?.ok === false) throw new Error(`${name}: ${result.message}`);
  };
  const choose = (path) =>
    link.app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [picked] });
    }, path);
  await ask('key:save', TEST_KEY);
  await ask('plan:task', { id: null, title: 'Finish the biology worksheet', due: day(0) });
  await ask('plan:task', { id: null, title: 'Return the library books', due: day(2) });
  await ask('plan:task', { id: null, title: 'Plan the weekend trip', due: null });
  await ask('plan:note', { id: null, text: 'Ask Priya about the lab group.' });
  await ask('plan:remind', { text: 'Call Sam', at: `${day(1)}T17:00`, repeat: 'none' });
  await ask('plan:timer', { kind: 'focus', label: 'Focus', minutes: 25, breakMinutes: 5 });
  await ask('memory:save', { id: null, kind: 'preference', text: 'I like short answers' });
  await ask('memory:save', { id: null, kind: 'person', text: 'Sam is my lab partner' });
  await ask('memory:save', { id: null, kind: 'project', text: 'My science fair is about tides' });
  await ask('routine:save', {
    id: null,
    name: 'Study mode',
    steps: [
      { kind: 'open_app', name: 'Notepad' },
      { kind: 'focus', minutes: 25, breakMinutes: 5 },
      { kind: 'music', query: 'quiet piano' },
    ],
  });
  // No sample folder: its path would show the name of whoever takes the pictures.
  await ask('service:connect', {
    service: 'google',
    clientId: 'sample-client',
    clientSecret: 'sample-secret',
    access: ['calendar', 'readMail', 'sendMail'],
  });
  services.state.events.push({
    id: 'sample',
    summary: 'Lunch with Priya',
    start: { dateTime: new Date(`${day(0)}T13:00`).toISOString() },
    end: { dateTime: new Date(`${day(0)}T14:00`).toISOString() },
  });
  await ask('plan:brief', 'morning');
  await choose(pdf);
  openAi.replies.push({ call: 'save_cards', input: { cards: CARDS } });
  await ask('study:import');
  openAi.replies.push(
    { call: 'web_search', input: { question: 'When is the next spring tide?' } },
    {
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: 'Spring tides happen around each full and new moon, about every two weeks.',
              annotations: [
                {
                  type: 'url_citation',
                  start_index: 0,
                  end_index: 10,
                  title: 'Tides and water levels',
                  url: 'https://oceanservice.noaa.gov/education/tutorial_tides/',
                },
              ],
            },
          ],
        },
      ],
    },
    { say: 'Spring tides come with each full and new moon, so about every two weeks.' },
  );
  await ask('chat:send', 'How often do spring tides happen?');
  await page.waitForFunction(() =>
    globalThis.link.request('assistant:get').then((view) => view.chat.length > 0),
  );
}
