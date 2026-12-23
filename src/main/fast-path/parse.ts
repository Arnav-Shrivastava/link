import type { Action } from '../../shared/actions';
import { parseKeys } from './keys';

export type Command =
  { kind: 'action'; action: Action } | { kind: 'control'; control: 'stop' | 'pause' | 'resume' };

const NUMBERS: Record<string, number> = {
  once: 1,
  one: 1,
  twice: 2,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const PHRASES: Record<string, string[]> = {
  copy: ['ctrl', 'c'],
  'copy that': ['ctrl', 'c'],
  paste: ['ctrl', 'v'],
  cut: ['ctrl', 'x'],
  undo: ['ctrl', 'z'],
  redo: ['ctrl', 'y'],
  save: ['ctrl', 's'],
  find: ['ctrl', 'f'],
  'select all': ['ctrl', 'a'],
  'new tab': ['ctrl', 't'],
  'open a new tab': ['ctrl', 't'],
  'close tab': ['ctrl', 'w'],
  'next tab': ['ctrl', 'tab'],
  'previous tab': ['ctrl', 'shift', 'tab'],
  'go back': ['alt', 'left'],
  'go forward': ['alt', 'right'],
  refresh: ['f5'],
  reload: ['f5'],
};

const action = (value: Action): Command => ({ kind: 'action', action: value });

/**
 * Recognizes simple commands without any network call. Anything that is not a clear, complete
 * match returns null so that the smart path can handle it.
 */
export function parseCommand(input: string, macKeys = false): Command | null {
  const original = input.trim();
  // Speech recognition adds capitals and a full stop.
  const text = original
    .replace(/^(?:(?:hey|ok|okay)\s+)?link[,\s]+/i, '')
    .replace(/^please\s+/i, '')
    .replace(/[,\s]+please[.!?]*$/i, '')
    .trim();
  const lower = text
    .toLowerCase()
    .replace(/[.!?]+$/, '')
    .trim();

  if (/^(stop|cancel|abort|stop it|stop that)$/.test(lower))
    return { kind: 'control', control: 'stop' };
  if (/^(pause|wait|hold on)$/.test(lower)) return { kind: 'control', control: 'pause' };
  if (/^(resume|continue|carry on|go on)$/.test(lower))
    return { kind: 'control', control: 'resume' };

  const typed = /^(?:type|write)\s+(.+)$/is.exec(text)?.[1];
  // "Write an email about..." is a request to compose, not text to type.
  if (typed && (/^type\s/i.test(text) || /^["“]/.test(typed))) {
    return action({ type: 'type', target: null, text: typed.replace(/^["“](.*)["”][.]?$/s, '$1') });
  }

  const phrase = PHRASES[lower];
  if (phrase) {
    const keys = macKeys ? phrase.map((key) => (key === 'ctrl' ? 'meta' : key)) : phrase;
    return action({ type: 'hotkey', keys });
  }

  const pressed = /^(?:press|hit)\s+(?:the\s+)?(.+?)(?:\s+key)?$/.exec(lower)?.[1];
  if (pressed) {
    const keys = parseKeys(pressed);
    return keys ? action({ type: 'hotkey', keys }) : null;
  }

  const scroll =
    /^(?:scroll|page)\s+(?:(?:the\s+)?page\s+)?(up|down|left|right)(?:\s+(a\s+(?:bit|little)|a\s+lot|(\w+)(?:\s+times)?))?$/.exec(
      lower,
    );
  if (scroll) {
    const [, direction, how, count] = scroll;
    const times = count === undefined ? 1 : (NUMBERS[count] ?? Number(count));
    if (how && !/^a\s/.test(how) && !(times >= 1 && times <= 10)) return null;
    const amount = !how ? 5 : /^a\s+lot/.test(how) ? 15 : /^a\s/.test(how) ? 2 : times * 5;
    return action({
      type: 'scroll',
      target: null,
      direction: direction as 'up' | 'down' | 'left' | 'right',
      amount: Math.min(amount, 20),
    });
  }

  const open = /^(?:open|launch|start)\s+(?:up\s+)?(?:the\s+)?(.+?)(?:\s+app)?$/.exec(lower)?.[1];
  if (open && open.length <= 60) return action({ type: 'open_app', name: open });
  const next =
    /^(?:switch|change|go)\s+(?:over\s+)?to\s+(?:the\s+)?(.+?)(?:\s+(?:app|window))?$/.exec(
      lower,
    )?.[1];
  if (next && next.length <= 60) return action({ type: 'switch_app', name: next });
  return null;
}

/** "Show me how to..." turns on guide mode for one task. */
export function asksForGuide(text: string): boolean {
  return /^(?:please\s+)?(?:show|teach|guide|walk)\s+me\s+(?:how|through|where)\b/i.test(
    text.trim(),
  );
}
