import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFiles } from '../../src/main/files/files';
import { refuseFolder } from '../../src/main/files/guard';
import { extractPages } from '../../src/main/study/pdf';
import { makePdf } from '../fixture/pdf.mjs';
import { memoryStore, setupAssistant } from './assistant-fakes';

let base: string;
let inbox: string;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'link-files-'));
  inbox = join(base, 'Inbox');
  mkdirSync(join(inbox, 'old'), { recursive: true });
  mkdirSync(join(base, 'Private'));
  writeFileSync(join(inbox, 'may invoice.txt'), 'Total 40');
  writeFileSync(join(inbox, 'old', 'april invoice.txt'), 'Total 30');
  writeFileSync(join(inbox, '.env'), 'KEY=1');
  writeFileSync(join(base, 'Private', 'diary.txt'), 'secret');
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function setup() {
  const made = createFiles({
    store: memoryStore(),
    onChange: () => undefined,
    pickFolder: () => Promise.resolve(inbox),
    readPdf: extractPages,
    forbidden: [join(base, 'AppData')],
  });
  made.files.add(inbox);
  return made;
}

describe('choosing folders', () => {
  it('refuses drives, system folders and Link’s own data', () => {
    expect(refuseFolder(parse(process.cwd()).root, [])).toMatch(/whole drive/);
    expect(refuseFolder(inbox, [inbox])).toMatch(/own data/);
    expect(refuseFolder(base, [inbox])).toMatch(/own data/);
    expect(refuseFolder(inbox, [])).toBeNull();
    // The same folder, reached through a link, is still Link's own.
    symlinkSync(inbox, join(base, 'alias'), 'junction');
    expect(refuseFolder(inbox, [join(base, 'alias')])).toMatch(/own data/);
  });

  it('offers no tools until there is a folder', () => {
    const { tools, files } = setup();
    expect(tools()).toHaveLength(4);
    files.remove(files.folders[0]?.id ?? '');
    expect(tools()).toEqual([]);
  });
});

describe('reading', () => {
  it('finds files by words and never lists secrets', () => {
    const { files } = setup();
    expect(files.find('invoice april')).toEqual([
      expect.stringMatching(/^Inbox\/old\/april invoice\.txt /),
    ]);
    expect(files.find('').join()).not.toContain('.env');
  });

  it('reads text and real PDFs, with page numbers', async () => {
    const { files } = setup();
    writeFileSync(join(inbox, 'notes.pdf'), makePdf([['First page words'], ['Second page words']]));
    expect(await files.read('Inbox/may invoice.txt')).toBe('Total 40');
    expect(await files.read('Inbox/notes.pdf')).toMatch(
      /\[Page 1\]\s+First page words\s+\[Page 2\]\s+Second page words/,
    );
  });

  it.each([
    'Inbox/../Private/diary.txt',
    'Inbox/..\\Private\\diary.txt',
    'Private/diary.txt',
    'C:/Windows/win.ini',
    '/etc/passwd',
    'Inbox/.env',
    'Inbox/may invoice.txt:hidden',
    'Inbox/old./april invoice.txt',
    'Inbox/con',
    'Inbox/link/diary.txt',
  ])('refuses %s', async (path) => {
    // A junction needs no special rights on Windows.
    symlinkSync(join(base, 'Private'), join(inbox, 'link'), 'junction');
    const { files } = setup();
    await expect(files.read(path)).rejects.toThrow();
    expect(files.find('diary')).toEqual([]);
  });
});

describe('moving', () => {
  it('moves into new folders and puts everything back', () => {
    const { files } = setup();
    files.apply([
      { from: 'Inbox/may invoice.txt', to: 'Inbox/Invoices/2026/may.txt' },
      { from: 'Inbox/old/april invoice.txt', to: 'Inbox/Invoices/april.txt' },
    ]);
    expect(readFileSync(join(inbox, 'Invoices', '2026', 'may.txt'), 'utf8')).toBe('Total 40');
    expect(files.view.lastChange?.count).toBe(2);
    expect(files.undo()).toBe(2);
    expect(readdirSync(inbox).sort()).toEqual(['.env', 'may invoice.txt', 'old']);
    expect(existsSync(join(inbox, 'old', 'april invoice.txt'))).toBe(true);
    expect(() => files.undo()).toThrow(/nothing to undo/);
  });

  it.each([
    [[{ from: 'Inbox/may invoice.txt', to: 'Inbox/old/april invoice.txt' }], /already exists/],
    [[{ from: 'Inbox/may invoice.txt', to: 'Inbox/may.exe' }], /file types/],
    [[{ from: 'Inbox/none.txt', to: 'Inbox/x.txt' }], /no file/],
    [[{ from: 'Inbox/may invoice.txt', to: 'Private/x.txt' }], /not one of/],
    [
      [
        { from: 'Inbox/may invoice.txt', to: 'Inbox/x.txt' },
        { from: 'Inbox/old/april invoice.txt', to: 'Inbox/X.txt' },
      ],
      /already exists/,
    ],
  ])('changes nothing when a move is not possible: %j', (moves, reason) => {
    const { files } = setup();
    expect(() => files.apply(moves)).toThrow(reason);
    expect(existsSync(join(inbox, 'may invoice.txt'))).toBe(true);
    expect(existsSync(join(inbox, 'old', 'april invoice.txt'))).toBe(true);
  });

  it('does not undo over a file that appeared since', () => {
    const { files } = setup();
    files.apply([{ from: 'Inbox/may invoice.txt', to: 'Inbox/may.txt' }]);
    writeFileSync(join(inbox, 'may invoice.txt'), 'new');
    expect(() => files.undo()).toThrow(/changed since/);
    expect(readFileSync(join(inbox, 'may invoice.txt'), 'utf8')).toBe('new');
  });

  it('shows every move before it happens', async () => {
    const { tools } = setup();
    const moves = [{ from: 'Inbox/may invoice.txt', to: 'Inbox/Invoices/may.txt' }];
    const { controller, reach, decide } = setupAssistant({
      tools: tools(),
      settings: { mode: 'approve_risky' },
      moves: [{ call: 'files_move', input: { moves } }, { say: 'Sorted.' }],
    });
    controller.submit('sort my invoices', false);
    await reach('approval');
    expect(controller.view.approval?.detail).toBe(
      'Inbox/may invoice.txt\n    to Inbox/Invoices/may.txt',
    );
    expect(existsSync(join(inbox, 'may invoice.txt'))).toBe(true);
    decide('approve');
    await reach('done');
    expect(existsSync(join(inbox, 'Invoices', 'may.txt'))).toBe(true);
  });
});
