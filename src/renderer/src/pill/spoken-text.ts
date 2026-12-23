import type { Settings } from '../../../shared/settings';
import type { TaskView } from '../../../shared/task';

interface Voice {
  lang: string;
  localService: boolean;
  default: boolean;
}

const LIMIT = 900;

/** What to read aloud: the words, without addresses and list marks, and not too long. */
export function speakable(text: string): string {
  const plain = text
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[*_`#>]/g, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/([.!?:,]) ?\./g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= LIMIT) return plain;
  const cut = plain.slice(0, LIMIT);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return `${end > 200 ? cut.slice(0, end + 1) : cut} The rest is on the screen.`;
}

/** Whether this answer should be read aloud. Approvals never are: they have to be read. */
export function shouldSpeak(task: TaskView, mode: Settings['spokenReplies']): boolean {
  if (mode === 'off' || (mode === 'voice' && !task.spoken)) return false;
  return ['done', 'asking', 'error'].includes(task.status) && !!task.message;
}

/**
 * Only voices that run on this computer. Others send the text to a company that the user did not
 * choose.
 */
export function pickVoice<V extends Voice>(voices: readonly V[], language: string): V | null {
  const local = voices.filter((voice) => voice.localService);
  const short = language.slice(0, 2).toLowerCase();
  return (
    local.find((voice) => voice.lang.toLowerCase() === language.toLowerCase()) ??
    local.find((voice) => voice.lang.toLowerCase().startsWith(short)) ??
    local.find((voice) => voice.default) ??
    local[0] ??
    null
  );
}
