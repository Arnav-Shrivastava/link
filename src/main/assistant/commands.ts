import { parseMinutes, parseWhen } from '../planning/when';

export interface LocalCall {
  tool: string;
  input: unknown;
}

const pad = (value: number) => String(value).padStart(2, '0');
/** Local time without a zone, the form that every tool takes. */
export const localIso = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Remind me to call Sam at 5": finds where the task ends and the time begins. */
function parseReminder(text: string, now: Date): LocalCall | null {
  const body = /^remind me\s+(.+)$/i.exec(text)?.[1];
  if (!body) return null;
  const words = body.split(' ');
  const make = (what: string[], when: string[]): LocalCall | null => {
    const task = what.join(' ').replace(/^(to|about|that)\s+/i, '');
    const time = parseWhen(when.join(' '), now);
    return task && time
      ? {
          tool: 'reminder_add',
          input: { text: capital(task), ...stamp(time.at), repeat: time.repeat },
        }
      : null;
  };
  // "to call Sam at 5"
  if (/^(to|about|that)$/i.test(words[0] ?? '')) {
    for (let split = 2; split < words.length; split++) {
      const call = make(words.slice(0, split), words.slice(split));
      if (call) return call;
    }
    return null;
  }
  // "at 5 to call Sam"
  const to = words.findIndex((word) => /^(to|about|that)$/i.test(word));
  return to > 0 ? make(words.slice(to), words.slice(0, to)) : null;
}

/** Seconds matter for "in 30 seconds", so they are kept separately. */
const stamp = (at: Date): { at: string } => ({
  at: `${localIso(at)}:${pad(at.getSeconds())}`,
});

/** Recognizes clear assistant commands without the model. Anything else returns null. */
export function parseAssistantCommand(input: string, now: Date): LocalCall | null {
  const text = input
    .trim()
    .replace(/^(?:(?:hey|ok|okay)\s+)?link[,\s]+/i, '')
    .replace(/^please\s+/i, '')
    .replace(/[.!]+$/, '')
    .replace(/\s+/g, ' ');

  const reminder = parseReminder(text, now);
  if (reminder) return reminder;

  const focus = /^(?:start (?:a )?)?focus(?: session)?(?: (?:for )?(.+))?$/i.exec(text);
  if (focus) {
    const minutes = focus[1] ? parseMinutes(focus[1]) : 25;
    return minutes ? { tool: 'focus_start', input: { minutes, breakMinutes: 5 } } : null;
  }

  const timer =
    /^(?:(?:set|start) (?:a |an )?)?timer (?:for )?(.+)$/i.exec(text)?.[1] ??
    /^(?:(?:set|start) (?:a |an )?)?(.+?)[ -]timer$/i.exec(text)?.[1];
  const minutes = timer ? parseMinutes(timer) : null;
  if (minutes) return { tool: 'timer_start', input: { label: 'Timer', minutes } };

  const task =
    /^add (?:a )?(?:task|to-?do)(?: to)?:? (.+)$/i.exec(text)?.[1] ??
    /^add (.+) to (?:my |the )?(?:list|tasks?(?: list)?|to-?dos?(?: list)?)$/i.exec(text)?.[1];
  if (task) return { tool: 'task_add', input: { title: capital(task), due: null } };

  const note = /^(?:take a |make a |add a )?note(?: that)?:? (.+)$/i.exec(text)?.[1];
  if (note) return { tool: 'note_add', input: { text: capital(note) } };

  const memory = /^remember (?:that )?(.+)$/i.exec(text)?.[1];
  if (memory) return { tool: 'memory_save', input: { kind: guessKind(memory), text: memory } };
  return null;
}

function guessKind(text: string): 'preference' | 'person' | 'project' | 'routine' {
  if (
    /\b(every|each|usually|always)\b.*\b(day|morning|evening|week|night|\w+day)s?\b/i.test(text)
  ) {
    return 'routine';
  }
  if (/\bproject\b/i.test(text)) return 'project';
  if (/^my (?!favou?rite)[\w-]+ is [A-Z]/.test(text) || /^[A-Z][a-z]+ is\b/.test(text))
    return 'person';
  return 'preference';
}
