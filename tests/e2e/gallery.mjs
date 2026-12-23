// Captures every screen in light and dark for review. The task states are samples, sent to the
// real windows; nothing is controlled.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchLink, ONBOARDED } from './launch.mjs';

const step = (id, icon, text, state = 'done') => ({ id, icon, text, state });
const base = { goal: 'x', message: null, steps: [], approval: null, guide: false, usage: null };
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

const HISTORY = [
  {
    at: '2026-12-23T09:30:00.000Z',
    goal: 'Draft a note to Sam about the report',
    outcome: 'The draft is ready. I did not send it.',
    actions: steps.map((item) => item.text),
  },
  {
    at: '2026-12-22T16:05:00.000Z',
    goal: 'scroll down',
    outcome: 'Done.',
    actions: ['Scroll down'],
  },
];

mkdirSync('artifacts/gallery', { recursive: true });
await Promise.all(['light', 'dark'].flatMap((theme) => [app(theme, false), app(theme, true)]));

async function app(theme, onboarding) {
  // Several copies run at once, and each shortcut can belong to only one.
  const first = 13 + (theme === 'dark' ? 4 : 0) + (onboarding ? 2 : 0);
  const link = await launchLink({
    settings: {
      ...ONBOARDED,
      theme,
      onboarded: !onboarding,
      hotkey: `F${first}`,
      voiceHotkey: `F${first + 1}`,
    },
  });
  writeFileSync(join(link.profile, 'history.json'), JSON.stringify(HISTORY));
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
          BrowserWindow.getAllWindows()
            .find((window) => window.webContents.getURL().endsWith(suffix))
            ?.webContents.send(`push:${name}`, data);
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
    for (const name of ['OpenAI', 'Safety', 'Voice', 'Shortcuts', 'Appearance', 'History']) {
      await page.getByRole('button', { name, exact: true }).click();
      await settle(page);
      if (name === 'History') await page.locator('summary').first().click();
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
  }
}
