import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createResponder } from '../../src/main/core/openai';
import { chargeFor } from '../../src/main/core/prices';
import { SpendGuard, spendSchema } from '../../src/main/core/spend';
import { openDataKey, Store } from '../../src/main/core/store';
import { decide, type GateInput } from '../../src/main/tools/gate';
import { Taint } from '../../src/main/tools/runner';
import { tool } from '../../src/main/tools/tool';
import { memoryStore, setupAssistant } from './assistant-fakes';

const itemSchema = z.strictObject({ id: z.string(), text: z.string() });
const PRICES = join('config', 'prices.json');

describe('Store', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'link-store-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('keeps records, and never as readable text', () => {
    const path = join(dir, 'link.db');
    const key = randomBytes(32);
    const store = new Store(path, key);
    store.collection('notes', itemSchema).put({ id: 'a', text: 'a private sentence' });
    store.close();
    expect(readFileSync(path).includes('private sentence')).toBe(false);
    const again = new Store(path, key);
    expect(again.collection('notes', itemSchema).get('a')?.text).toBe('a private sentence');
    again.close();
    const wrongKey = new Store(path, randomBytes(32));
    expect(wrongKey.collection('notes', itemSchema).all()).toEqual([]);
    wrongKey.close();
  });

  it('runs each migration once and refuses data from a newer version', () => {
    const path = join(dir, 'link.db');
    const key = randomBytes(32);
    const first = vi.fn();
    const second = vi.fn();
    new Store(path, key, [first]).close();
    new Store(path, key, [first, second]).close();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(() => new Store(path, key, [first])).toThrow(/newer version/);
  });

  it('never replaces a lost key while there is data', async () => {
    const path = join(dir, 'link.db');
    writeFileSync(path, 'data');
    const vault = { hasKey: () => false, save: vi.fn() };
    await expect(openDataKey(vault as never, path)).rejects.toThrow(/cannot unlock/);
    expect(vault.save).not.toHaveBeenCalled();
  });
});

describe('spending caps', () => {
  const guard = (now: () => Date) =>
    new SpendGuard(
      memoryStore().collection('spend', spendSchema),
      () => ({ dailyCapUsd: 1, monthlyCapUsd: 1.5 }),
      now,
    );

  it('stops at the daily cap, then at the monthly one', () => {
    let day = new Date(2026, 4, 1);
    const spend = guard(() => day);
    spend.check();
    spend.add(1);
    expect(() => {
      spend.check();
    }).toThrow(/daily/);
    day = new Date(2026, 4, 2);
    spend.check();
    spend.add(0.6);
    expect(() => {
      spend.check();
    }).toThrow(/monthly/);
    day = new Date(2026, 5, 1);
    spend.check();
  });

  it('counts an unknown model at the highest price', () => {
    const usage = { input: 1e6, cached: 0, cacheWrite: 0, output: 0 };
    expect(chargeFor(PRICES, 'gpt-6.1-terra', usage, 2)).toBeCloseTo(1.02);
    expect(chargeFor(PRICES, 'something-new', usage)).toBeCloseTo(8);
    expect(chargeFor('missing.json', 'x', usage)).toBeGreaterThan(5);
  });

  it('sends nothing once the cap is reached', async () => {
    const request = vi.fn<typeof fetch>();
    const budget = {
      check: () => {
        throw new Error('cap');
      },
      add: () => undefined,
    };
    const respond = createResponder('https://x', () => Promise.resolve('k'), budget, request);
    await expect(respond({ model: 'm' }, new AbortController().signal)).rejects.toThrow('cap');
    expect(request).not.toHaveBeenCalled();
  });
});

const base: GateInput = {
  risk: 'read',
  egress: false,
  memory: false,
  reason: 'r',
  origin: 'model',
  tainted: false,
  mode: 'approve_all',
  guide: false,
  paused: false,
};

describe('the permission gate', () => {
  it.each<[string, Partial<GateInput>, string]>([
    ['reading is allowed', {}, 'allow'],
    ['nothing runs while paused', { paused: true, origin: 'direct' }, 'deny'],
    ['the background cannot change anything', { origin: 'background', risk: 'write' }, 'deny'],
    ['the background cannot send', { origin: 'background', egress: true }, 'deny'],
    ['guide mode cannot change anything', { guide: true, risk: 'write' }, 'deny'],
    ['guide only cannot either', { mode: 'guide_only', risk: 'critical' }, 'deny'],
    ['a change asks by default', { risk: 'write' }, 'confirm'],
    ['the user’s own exact command does not', { risk: 'write', origin: 'direct' }, 'allow'],
    ['a critical one always asks', { risk: 'critical', origin: 'direct' }, 'confirm'],
    [
      'even in a routine',
      { risk: 'critical', origin: 'routine', mode: 'approve_risky' },
      'confirm',
    ],
    ['searching is allowed at first', { egress: true }, 'allow'],
    ['but asks after untrusted text', { egress: true, tainted: true }, 'confirm'],
    ['changes ask then too', { risk: 'write', tainted: true, mode: 'approve_risky' }, 'confirm'],
    ['memories are refused then', { risk: 'write', tainted: true, memory: true }, 'deny'],
  ])('%s', (_name, change, expected) => {
    expect(decide({ ...base, ...change }).kind).toBe(expected);
  });
});

const ran: string[] = [];
const demo = (name: string, extra: object = {}) =>
  tool({
    name,
    description: name,
    input: z.strictObject({ text: z.string() }),
    risk: 'write',
    card: ({ text }) => ({ title: `${name} ${text}` }),
    run: ({ text }) => {
      ran.push(`${name} ${text}`);
      return Promise.resolve('Done.');
    },
    ...extra,
  });

describe('the router', () => {
  beforeEach(() => {
    ran.length = 0;
  });

  it('answers without touching anything', async () => {
    const { controller, conversation, reach, adapter } = setupAssistant({
      tools: [],
      moves: [{ say: 'Paris.' }],
    });
    controller.submit('what is the capital of France', false);
    await reach('done');
    expect(controller.view.message).toBe('Paris.');
    expect(conversation.turns).toHaveLength(1);
    expect(adapter.calls.filter((call) => !call.startsWith('watch'))).toEqual([]);
  });

  it('runs a tool only after approval, and logs it', async () => {
    const {
      controller,
      decide: answer,
      log,
      reach,
    } = setupAssistant({
      tools: [demo('add')],
      moves: [{ call: 'add', input: { text: 'milk' } }, { say: 'Added.' }],
    });
    controller.submit('put milk on my list', false);
    await reach('approval');
    expect(ran).toEqual([]);
    expect(controller.view.approval?.title).toBe('add milk');
    answer('approve');
    await reach('done');
    expect(ran).toEqual(['add milk']);
    expect(log.list()[0]).toMatchObject({ kind: 'tool', title: 'add milk', outcome: 'Done.' });
  });

  it('does not run a skipped tool, a bad input or an unknown tool', async () => {
    const {
      controller,
      decide: answer,
      bodies,
      reach,
    } = setupAssistant({
      tools: [demo('add')],
      moves: [
        { call: 'add', input: { text: 'milk' } },
        { call: 'add', input: { text: 5 } },
        { call: 'format_disk', input: {} },
        { say: 'Nothing was added.' },
      ],
    });
    controller.submit('put milk on my list', false);
    await reach('approval');
    answer('skip');
    await reach('done');
    expect(ran).toEqual([]);
    expect(JSON.stringify(bodies.at(-1))).toContain('No such tool');
  });

  it('stops if Link is paused while a card is open', async () => {
    const {
      controller,
      decide: answer,
      reach,
      settings,
    } = setupAssistant({
      tools: [demo('add')],
      moves: [{ call: 'add', input: { text: 'milk' } }, { say: 'ok' }],
    });
    controller.submit('put milk on my list', false);
    await reach('approval');
    settings.current = { ...settings.current, paused: true };
    answer('approve');
    await reach('done');
    expect(ran).toEqual([]);
    expect(controller.submit('hello there', false).ok).toBe(false);
  });

  it('hands the screen agent the user’s words, not the model’s', async () => {
    const goals: string[] = [];
    const { controller, reach } = setupAssistant({
      tools: [],
      moves: [{ call: 'use_computer', input: {} }],
      useScreen: (task) => {
        goals.push(task.session.goal);
        return Promise.resolve('The setting is on.');
      },
    });
    controller.submit('turn on night light', false);
    await reach('done');
    expect(goals).toEqual(['turn on night light']);
  });

  it('asks the user and carries on with the answer', async () => {
    const { controller, bodies, reach } = setupAssistant({
      tools: [],
      moves: [{ call: 'ask_user', input: { question: 'Which Sam?' } }, { say: 'Sam Lee it is.' }],
    });
    controller.submit('who is sam', false);
    await reach('asking');
    controller.submit('Sam Lee', false);
    await reach('done');
    expect(JSON.stringify(bodies[1])).toContain('Sam Lee');
  });

  it('remembers taint across follow-up questions', async () => {
    const reader = demo('read', { risk: 'read', untrusted: true });
    const { controller, reach } = setupAssistant({
      tools: [reader, demo('look_up', { risk: 'read', egress: true })],
      moves: [
        { call: 'read', input: { text: 'mail' } },
        { say: 'It says hello.' },
        { call: 'look_up', input: { text: 'secret' } },
        { say: 'ok' },
      ],
    });
    controller.submit('read my mail', false);
    await reach('done');
    controller.submit('now look that up', false);
    await reach('approval');
    expect(controller.view.approval?.critical).toBe(true);
  });

  it('keeps the first taint', () => {
    const taint = new Taint();
    taint.mark('email');
    taint.mark('web');
    expect(taint.source).toBe('email');
  });
});
