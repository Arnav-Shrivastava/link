import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Respond } from '../../src/main/core/openai';
import { extractPages } from '../../src/main/study/pdf';
import { chunkPages, revisionDates, Study, verifyCards } from '../../src/main/study/study';
import { makePdf } from '../fixture/pdf.mjs';
import { memoryStore } from './assistant-fakes';

const card = (page: number, quote: string) => ({
  front: 'What do plants use?',
  back: 'Light',
  wrong: ['Sand', 'Salt', 'Smoke'],
  page,
  quote,
});
const PAGES = ['Plants use light to make sugar.', 'Roots take up water from soil.'];
const signal = new AbortController().signal;

describe('page references', () => {
  it('keeps a real quote, corrects its page, and drops an invented one', () => {
    const checked = verifyCards(
      [
        card(1, 'plants use LIGHT, to make sugar'),
        card(1, 'Roots take up water'),
        card(2, 'Plants sing to each other'),
        card(9, 'use light'),
      ],
      PAGES,
    );
    expect(checked.map((item) => item.page)).toEqual([1, 2, 1]);
  });

  it('covers a long document in a limited number of parts', () => {
    const chunks = chunkPages(Array.from({ length: 200 }, () => 'x'.repeat(3000)));
    expect(chunks.length).toBe(8);
    expect(chunks.at(-1)?.[0]?.page).toBeGreaterThan(150);
    expect(chunkPages(['', ' '])).toEqual([]);
  });
});

describe('Study', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'link-study-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function setup(cards: unknown) {
    const clock = { now: new Date(2026, 4, 1, 9) };
    const bodies: Record<string, unknown>[] = [];
    const respond: Respond = (body) => {
      bodies.push(body);
      return Promise.resolve({
        output: [
          { type: 'function_call', name: 'save_cards', arguments: JSON.stringify({ cards }) },
        ],
        usage: { input: 0, cached: 0, cacheWrite: 0, output: 0 },
      });
    };
    const study = new Study({
      store: memoryStore(),
      respond,
      model: () => 'm',
      readPdf: extractPages,
      onChange: () => undefined,
      now: () => clock.now,
    });
    const path = join(dir, 'Biology.pdf');
    writeFileSync(path, makePdf(PAGES.map((page) => [page])));
    return { study, path, clock, bodies };
  }

  it('makes a deck from a real PDF and spaces the reviews', async () => {
    const { study, path, clock, bodies } = setup([card(1, 'Plants use light')]);
    await study.importPdf(path, signal);
    expect(study.decks).toMatchObject([{ name: 'Biology', pages: 2, cards: 1, due: 1 }]);
    expect(bodies[0]?.['tools']).toHaveLength(1);
    const deck = study.decks[0]?.id ?? '';
    const id = study.cards(deck)[0]?.id ?? '';
    study.review(id, 'easy');
    expect(study.decks[0]?.due).toBe(0);
    const first = clock.now;
    clock.now = new Date(2026, 5, 30);
    expect(study.decks[0]?.due).toBe(1);
    const second = new Date(study.review(id, 'easy'));
    expect(second.getTime() - clock.now.getTime()).toBeGreaterThan(
      clock.now.getTime() - first.getTime(),
    );
  });

  it('saves nothing when no card can be verified', async () => {
    const { study, path } = setup([card(1, 'This is not in the document')]);
    await expect(study.importPdf(path, signal)).rejects.toThrow(/No usable cards/);
    expect(study.decks).toEqual([]);
    expect(study.progress).toBeNull();
  });

  it('refuses a file that is not a PDF', async () => {
    const { study, path } = setup([]);
    writeFileSync(path, 'not a pdf');
    await expect(study.importPdf(path, signal)).rejects.toThrow();
  });
});

describe('revision plan', () => {
  it('ends the day before the exam, with sessions getting closer', () => {
    const dates = revisionDates(new Date(2026, 4, 1), new Date(2026, 4, 31), 5);
    expect(dates[0]).toBe('2026-05-01');
    expect(dates.at(-1)).toBe('2026-05-30');
    const days = dates.map((date) => Number(date.slice(-2)));
    const gaps = days.slice(1).map((day, index) => day - (days[index] ?? 0));
    expect(gaps[0]).toBeGreaterThan(gaps.at(-1) ?? 99);
    expect(() => revisionDates(new Date(2026, 4, 1), new Date(2026, 4, 1), 3)).toThrow(/after/);
  });
});
