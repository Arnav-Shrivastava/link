import { describe, expect, it } from 'vitest';
import { normalizeKeys, parseKeys } from '../../src/main/fast-path/keys';
import { matchName } from '../../src/main/fast-path/match';
import { asksForGuide, parseCommand } from '../../src/main/fast-path/parse';

const act = (text: string) => {
  const command = parseCommand(text);
  return command?.kind === 'action' ? command.action : command;
};

describe('parseCommand', () => {
  it.each([
    ['open chrome', { type: 'open_app', name: 'chrome' }],
    ['Open Chrome.', { type: 'open_app', name: 'chrome' }],
    ['Please launch the calculator app', { type: 'open_app', name: 'calculator' }],
    ['Switch to Notepad.', { type: 'switch_app', name: 'notepad' }],
    ['press enter', { type: 'hotkey', keys: ['enter'] }],
    ['Press Control Shift T', { type: 'hotkey', keys: ['ctrl', 'shift', 't'] }],
    ['hit ctrl+s', { type: 'hotkey', keys: ['ctrl', 's'] }],
    ['press page down', { type: 'hotkey', keys: ['pagedown'] }],
    ['scroll down', { type: 'scroll', target: null, direction: 'down', amount: 5 }],
    ['Scroll up a bit.', { type: 'scroll', target: null, direction: 'up', amount: 2 }],
    ['scroll down three times', { type: 'scroll', target: null, direction: 'down', amount: 15 }],
    ['type Hello, World!', { type: 'type', target: null, text: 'Hello, World!' }],
    ['select all', { type: 'hotkey', keys: ['ctrl', 'a'] }],
  ])('understands "%s"', (text, expected) => {
    expect(act(text)).toEqual(expected);
  });

  it('uses Command on macOS', () => {
    expect(parseCommand('copy', true)).toMatchObject({ action: { keys: ['meta', 'c'] } });
  });

  it.each(['stop', 'Stop.', 'cancel'])('stops on "%s"', (text) => {
    expect(act(text)).toEqual({ kind: 'control', control: 'stop' });
  });

  it.each([
    'write an email to Sam about lunch',
    'press the blue button',
    'find the display settings',
    'scroll down until you see pricing',
    'scroll down 900 times',
  ])('leaves "%s" to the smart path', (text) => {
    expect(act(text)).toBeNull();
  });
});

it('recognizes requests for guidance', () => {
  expect(asksForGuide('Show me how to change the wallpaper')).toBe(true);
  expect(asksForGuide('show me the weather')).toBe(false);
});

describe('keys', () => {
  it('gives each shortcut one spelling', () => {
    expect(normalizeKeys(['S', 'Shift', 'Control'])).toEqual(['ctrl', 'shift', 's']);
    expect(parseKeys('windows r')).toEqual(['meta', 'r']);
  });
  it.each([[[]], [['a', 'b']], [['nope']], [['ctrl', 'shift']]])('rejects %j', (keys) => {
    expect(normalizeKeys(keys)).toBeNull();
  });
});

describe('matchName', () => {
  const apps = ['Google Chrome', 'Chrome Remote Desktop', 'Uninstall Zoom', 'Word', 'WordPad'];
  const find = (name: string) => matchName(name, apps, (app) => app);
  it('prefers the app itself', () => {
    expect(find('chrome')).toBe('Google Chrome');
    expect(find('word pad')).toBe('WordPad');
    expect(find('word')).toBe('Word');
  });
  it('does not guess', () => {
    expect(find('zoom')).toBeNull();
    expect(find('photoshop')).toBeNull();
  });
});
