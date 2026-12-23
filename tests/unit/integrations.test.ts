import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freeSlots } from '../../src/main/integrations/calendar';
import { GitHub } from '../../src/main/integrations/github';
import { buildMessage, htmlToText } from '../../src/main/integrations/gmail';
import { createHub } from '../../src/main/integrations/hub';
import { Notion } from '../../src/main/integrations/notion';
import { Secrets } from '../../src/main/integrations/secrets';
import { homeAddress, homeRisk, SmartHome } from '../../src/main/integrations/smart-home';
import { startServices } from '../fixture/services.mjs';
import { setupAssistant } from './assistant-fakes';

/** Reversible and visibly not plain text, like the real one. */
const encryption = {
  isAvailable: () => true,
  encrypt: (text: string) => Promise.resolve(Buffer.from(text).reverse()),
  decrypt: (data: Buffer) => Promise.resolve(Buffer.from(data).reverse().toString()),
};
let dir: string;
let services: Awaited<ReturnType<typeof startServices>>;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'link-hub-'));
  services = await startServices();
});
afterEach(async () => {
  await services.close();
  rmSync(dir, { recursive: true, force: true });
});

const hub = () =>
  createHub({
    folder: dir,
    encryption,
    // A browser follows the redirect back to Link.
    openBrowser: async (url) => {
      await fetch(url);
    },
    onChange: () => undefined,
    testServer: services.url,
  });
const GOOGLE = {
  service: 'google' as const,
  clientId: 'client-id-1',
  clientSecret: 'client-secret-1',
  access: ['calendar' as const, 'readMail' as const, 'sendMail' as const],
};
const names = (made: Awaited<ReturnType<typeof hub>>) => made.tools().map((tool) => tool.name);
const signal = new AbortController().signal;
const run = async (made: Awaited<ReturnType<typeof hub>>, name: string, input: unknown) => {
  const call = made
    .tools()
    .find((tool) => tool.name === name)
    ?.bind(input);
  if (!call) throw new Error('Refused');
  return (await call.run(signal)).text;
};

describe('connecting Google', () => {
  it('offers nothing until the user connects, and only what they allowed', async () => {
    const made = await hub();
    expect(names(made)).toEqual([]);
    const outcome = await made.handlers['service:connect']({ ...GOOGLE, access: ['calendar'] });
    expect(outcome).toEqual({ ok: true });
    expect(names(made).every((name) => name.startsWith('calendar_'))).toBe(true);
    expect(made.view().google).toMatchObject({ state: 'connected', access: ['calendar'] });
  });

  it('stores tokens encrypted and finds them after a restart', async () => {
    await (await hub()).handlers['service:connect'](GOOGLE);
    const files = readdirSync(join(dir, 'secrets'));
    expect(files).toEqual(['google.bin']);
    const saved = readFileSync(join(dir, 'secrets', 'google.bin'), 'utf8');
    for (const secret of ['refresh-1', 'client-secret-1', 'access-']) {
      expect(saved).not.toContain(secret);
    }
    expect(names(await hub())).toContain('email_send');
  });

  it('refreshes an old token once, and asks to reconnect when Google refuses', async () => {
    services.state.expiresIn = 1;
    const made = await hub();
    await made.handlers['service:connect'](GOOGLE);
    services.state.expiresIn = 3600;
    await Promise.all([
      run(made, 'email_list', { query: '', limit: 5 }),
      run(made, 'calendar_events', { from: '2026-05-01T00:00', to: '2026-05-02T00:00' }),
    ]);
    expect(services.state.requests.filter(({ path }) => path.endsWith('/token'))).toHaveLength(2);

    services.state.revoked = true;
    services.state.expiresIn = 1;
    const later = await hub();
    services.state.revoked = false;
    await later.handlers['service:reconnect']('google');
    services.state.revoked = true;
    await expect(run(later, 'email_list', { query: '', limit: 5 })).rejects.toThrow(/Reconnect/);
    expect(later.view().google.state).toBe('expired');

    services.state.revoked = false;
    services.state.expiresIn = 3600;
    expect(await later.handlers['service:reconnect']('google')).toEqual({ ok: true });
    expect(later.view().google.state).toBe('connected');
    later.handlers['service:disconnect']('google');
    expect(readdirSync(join(dir, 'secrets'))).toEqual([]);
  });

  it('ignores an answer without the right state', async () => {
    const made = await createHub({
      folder: dir,
      encryption,
      openBrowser: async (url) => {
        const back = new URL(new URL(url).searchParams.get('redirect_uri') ?? '');
        back.search = '?code=stolen&state=wrong';
        expect((await fetch(back)).status).toBe(404);
        await fetch(url);
      },
      onChange: () => undefined,
      testServer: services.url,
    });
    expect(await made.handlers['service:connect'](GOOGLE)).toEqual({ ok: true });
  });
});

describe('calendar and email', () => {
  it('creates, reads, moves and deletes an event', async () => {
    const made = await hub();
    await made.handlers['service:connect'](GOOGLE);
    const event = {
      title: 'Lunch',
      start: '2026-05-01T12:00',
      end: '2026-05-01T13:00',
      location: null,
      notes: null,
      guests: [],
    };
    await run(made, 'calendar_create', event);
    const day = { from: '2026-05-01T00:00', to: '2026-05-01T23:00' };
    expect(await run(made, 'calendar_events', day)).toMatch(/Lunch.*\[id e0\]/);
    const free = await run(made, 'calendar_free', { ...day, minutes: 60 });
    expect(free.split('\n')).toHaveLength(2);
    // Titles come from other people, so they stay out of a result that counts as trusted.
    expect(free).not.toContain('Lunch');
    await run(made, 'calendar_move', {
      id: 'e0',
      start: '2026-05-01T15:00',
      end: '2026-05-01T16:00',
    });
    expect(services.state.events[0]?.['start']).toEqual({
      dateTime: new Date('2026-05-01T15:00').toISOString(),
    });
    await run(made, 'calendar_delete', { id: 'e0' });
    expect(services.state.events).toEqual([]);
  });

  it('finds the gaps between events', () => {
    const at = (hour: number) => new Date(2026, 4, 1, hour);
    const event = (from: number, to: number, extra = {}) => ({
      id: 'x',
      start: { dateTime: at(from).toISOString() },
      end: { dateTime: at(to).toISOString() },
      ...extra,
    });
    const slots = freeSlots(
      [event(10, 11), event(10, 12), event(15, 17), event(13, 14, { transparency: 'transparent' })],
      at(0),
      at(23),
      90,
    );
    expect(slots.map(({ start, end }) => [start.getHours(), end.getHours()])).toEqual([[12, 15]]);
  });

  it('sends only after a click, in every mode, with the full text on the card', async () => {
    const made = await hub();
    await made.handlers['service:connect'](GOOGLE);
    const input = {
      to: ['sam@example.com'],
      subject: 'Café',
      body: 'See you then.',
      replyToId: 'm1',
    };
    const { controller, reach, decide } = setupAssistant({
      tools: made.tools(),
      settings: { mode: 'approve_risky' },
      moves: [{ call: 'email_send', input }, { say: 'Sent.' }],
    });
    controller.submit('reply to Sam', false);
    await reach('approval');
    expect(controller.view.approval).toMatchObject({ critical: true, detail: 'See you then.' });
    expect(controller.view.approval?.title).toContain('sam@example.com');
    expect(services.state.sent).toEqual([]);
    decide('approve');
    await reach('done');
    const [mail] = services.state.sent;
    expect(mail?.threadId).toBe('t1');
    const raw = Buffer.from(mail?.raw ?? '', 'base64url').toString();
    expect(raw).toContain('In-Reply-To: <abc@example.com>');
    expect(raw).toContain('Subject: =?UTF-8?B?');
  });

  it('refuses extra recipients hidden in a header', async () => {
    const base = { to: ['a@example.com'], body: 'x', inReplyTo: null };
    expect(() => buildMessage({ ...base, subject: 'Hi\r\nBcc: evil@example.com' })).toThrow();
    const made = await hub();
    await made.handlers['service:connect'](GOOGLE);
    await expect(
      run(made, 'email_send', {
        to: ['a@example.com, evil@example.com'],
        subject: 'x',
        body: 'x',
        replyToId: null,
      }),
    ).rejects.toThrow('Refused');
  });

  it('turns HTML into text', () => {
    expect(htmlToText('<style>a{}</style><p>One &amp; two</p><script>x()</script>Three')).toBe(
      'One & two\nThree',
    );
  });
});

describe('Spotify', () => {
  it('plays a playlist by name', async () => {
    const made = await hub();
    await made.handlers['service:connect']({ service: 'spotify', clientId: 'client-id-2' });
    await run(made, 'spotify_play', { query: 'focus', kind: 'playlist' });
    expect(services.state.played).toEqual([
      { path: '/spotify/api/me/player/play', json: { context_uri: 'spotify:playlist:1' } },
    ]);
  });
});

describe('GitHub', () => {
  it('accepts only tokens that can be limited, and only ever reads', async () => {
    const methods: string[] = [];
    const github = new GitHub(new Secrets(dir, encryption), 'https://github.test', (_url, init) => {
      methods.push(init?.method ?? '');
      return Promise.resolve(Response.json([]));
    });
    await expect(github.connect('ghp_classic')).rejects.toThrow(/fine-grained/);
    expect(github.state).toBe('off');
    await github.connect('github_pat_x');
    for (const tool of github.tools()) {
      expect(tool.untrusted).toBe(true);
      expect(tool.bind({ repo: 'a/b/../c', kind: 'issues', number: 1 })).toBeNull();
    }
    await github.tools()[0]?.bind({ repo: 'a/b', kind: 'issues' })?.run(signal);
    expect(new Set(methods)).toEqual(new Set(['GET']));
  });
});

describe('Notion', () => {
  it('keeps the old connection when a new token is refused', async () => {
    const answers = [Response.json({}), new Response('{}', { status: 401 })];
    const notion = new Notion(new Secrets(dir, encryption), 'https://notion.test', () =>
      Promise.resolve(answers.shift() ?? Response.error()),
    );
    await notion.connect('first-token');
    await expect(notion.connect('second-token')).rejects.toThrow();
    expect(notion.state).toBe('connected');
  });
});

describe('smart home', () => {
  it.each([
    ['light.desk', 'turn_on', 'write'],
    ['media_player.tv', 'media_pause', 'write'],
    ['lock.front', 'unlock', 'critical'],
    ['cover.garage', 'open_cover', 'critical'],
    ['alarm_control_panel.home', 'alarm_disarm', 'critical'],
    ['switch.heater', 'turn_on', 'critical'],
    ['light.garage_door', 'turn_on', 'critical'],
    ['script.anything', 'turn_on', 'critical'],
  ])('%s %s is %s', (entity, action, risk) => {
    expect(homeRisk(entity, action)).toBe(risk);
  });

  it('sends the token only over https or inside the home', () => {
    expect(homeAddress('http://homeassistant.local:8123/lovelace')).toBe(
      'http://homeassistant.local:8123',
    );
    expect(homeAddress('https://home.example.com')).toBe('https://home.example.com');
    for (const bad of ['http://example.com', 'ftp://10.0.0.1', 'https://a:b@example.com']) {
      expect(() => homeAddress(bad)).toThrow();
    }
    for (const bad of ['http://10.evil.example', 'http://[2001:db8::1]', 'http://8.8.8.8']) {
      expect(() => homeAddress(bad)).toThrow();
    }
  });

  it('asks before unlocking even when the user asked for it', async () => {
    const calls: string[] = [];
    const home = new SmartHome(new Secrets(dir, encryption), (url) => {
      calls.push(new URL(url).pathname);
      return Promise.resolve(Response.json({ entity_id: 'lock.front', state: 'locked' }));
    });
    await home.connect('http://localhost:8123', 'long-lived-token');
    const { controller, reach, decide } = setupAssistant({
      tools: home.tools(),
      settings: { mode: 'approve_risky' },
      moves: [
        { call: 'home_control', input: { entity: 'lock.front', action: 'unlock' } },
        { say: 'ok' },
      ],
    });
    controller.submit('unlock the front door', false);
    await reach('approval');
    decide('skip');
    await reach('done');
    expect(calls).not.toContain('/api/services/lock/unlock');
  });
});
