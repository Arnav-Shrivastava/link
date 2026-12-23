import { isPassive, type Action } from '../../shared/actions';
import type { Inspection } from '../../shared/helper-protocol';
import type { ApprovalMode } from '../../shared/settings';
import type { UiElement, WindowInfo } from '../../shared/ui-tree';
import { normalizeKeys } from '../fast-path/keys';
import { isBlockedName, isBlockedWindow, isTerminalName, isTerminalWindow } from './apps';

export type Verdict =
  | { kind: 'allow' }
  | { kind: 'confirm'; critical: boolean; reason: string }
  | { kind: 'deny'; reason: string };

export interface JudgeInput {
  action: Action;
  /** What is really at the target right now, read from the system and not from the model. */
  target: Inspection | null;
  /** The drop point of a drag. */
  second: Inspection | null;
  /** The window that Link is working in. Null only for actions that do not need one. */
  window: WindowInfo | null;
  mode: ApprovalMode;
  guide: boolean;
  /** The user gave this exact command themselves, so it is already approved if it is safe. */
  direct: boolean;
  blockedApps: readonly string[];
}

interface Risk {
  level: 'safe' | 'unclear' | 'critical';
  reason: string;
}

const SAFE: Risk = { level: 'safe', reason: '' };
const unclear = (reason: string): Risk => ({ level: 'unclear', reason });
const critical = (reason: string): Risk => ({ level: 'critical', reason });

/**
 * Words that always need a click to confirm. Several languages are covered; names in any other
 * script are treated as unclear, which also needs approval.
 */
const words = (list: string) => new RegExp(`\\b(${list})(s|ing)?\\b`);
const CRITICAL_WORDS: [RegExp, string][] = [
  [
    words(
      '(re)?send|submit|submitting|reply|replies|forward|share|sharing|call|dial|invite|enviar|senden|envoyer|invia|verzenden|partager|compartir|teilen',
    ),
    'This may send something to other people.',
  ],
  [
    words('post|publish|tweet|go live|deploy|merge|publicar|veroffentlichen|publier'),
    'This may publish something.',
  ],
  [
    words(
      'delet(e|ing)|remov(e|ing)|eras(e|ing)|discard|trash|recycle bin|empty|wipe|clear|format|reset|uninstall|block|leave|eliminar|borrar|loschen|entfernen|supprimer|elimina|excluir|apagar',
    ),
    'This may delete something.',
  ],
  [
    words(
      '(re)?pay|payment|buy|purchas(e|ing)|order|checkout|check out|(un)?subscribe|subscription|donat(e|ion)|transfer|withdraw|bid|pagar|comprar|kaufen|bezahlen|bestellen|payer|acheter|paga|acquista',
    ),
    'This may spend money or change a plan.',
  ],
  [
    words('install|update now|instalar|installieren|installer|installa'),
    'This may install software.',
  ],
  [
    words(
      'allow|grant|authoriz(e|ing)|authoris(e|ing)|permit|approv(e|ing)|accept|agree|trust|enabl(e|ing)|confirm|sign(?! in\\b)|permitir|autorizar|erlauben|zulassen|autoriser|accepter|akzeptieren|aceptar|consenti|confirmar|bestatigen|confirmer',
    ),
    'This may grant access or accept terms.',
  ],
  [/\b(log|sign) ?(out|off)\b/, 'This may sign you out.'],
  [words('run|execut(e|ing)|ejecutar|ausfuhren|executer'), 'This may run a program.'],
  [
    /\.(exe|msi|msix|bat|cmd|com|ps1|vbs|js|jar|scr|reg|lnk|sh|command|pkg|dmg|app)\b/,
    'This may run a program.',
  ],
];

/** Buttons and menu items that only move around an app. Any other button needs approval. */
const NAVIGATION =
  /^(back|go back|forward|go forward|next page|previous|previous page|search|find|menu|more|more options|show more|show less|see more|expand|collapse|minimize|maximize|restore|new tab|home|settings|cancel|zoom in|zoom out|refresh|reload|view|filter|sort|sort by|file|edit|insert|tools|window|help|options|details|overview|general|about|scroll up|scroll down|page up|page down|up|down)( menu)?$/;

const SELECTABLE = new Set([
  ...['edit', 'combobox', 'text', 'tab', 'treeitem', 'listitem', 'link', 'dataitem', 'headeritem'],
]);
const TYPEABLE = new Set(['edit', 'document', 'combobox']);

const SAFE_HOTKEYS = new Set([
  ...['escape', 'tab', 'shift+tab', 'up', 'down', 'left', 'right', 'home', 'end'],
  ...['pageup', 'pagedown', 'ctrl+home', 'ctrl+end', 'ctrl+c', 'ctrl+a', 'ctrl+f', 'ctrl+z'],
  ...[
    'ctrl+y',
    'ctrl+t',
    'ctrl+n',
    'ctrl+l',
    'ctrl+tab',
    'ctrl+shift+tab',
    'alt+left',
    'alt+right',
  ],
  ...['meta+c', 'meta+a', 'meta+f', 'meta+z', 'meta+shift+z', 'meta+t', 'meta+n', 'meta+l', 'f5'],
]);

const plain = (text: string) =>
  text
    .normalize('NFKD')
    // Accents, and invisible characters that can hide a word.
    .replace(/[\p{M}\p{Cf}]/gu, '')
    // "btnSend" is two words.
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/[&_]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();

export const hotkeyName = (keys: readonly string[]) => keys.join('+');

function nameRisk(name: string): Risk | null {
  for (const [pattern, reason] of CRITICAL_WORDS) if (pattern.test(name)) return critical(reason);
  // The word lists cannot judge other scripts.
  if (/[^\p{Script=Latin}\p{Script=Common}]/u.test(name)) {
    return unclear('Link cannot tell what this does.');
  }
  return null;
}

function clickRisk(action: Action, element: UiElement | null): Risk {
  if (!element) return unclear('Link cannot tell what is at this point.');
  const name = plain(element.name);
  const risk = nameRisk(name);
  if (risk) return risk;
  if (isTerminalName(element.name)) {
    return critical('This may open a terminal, which can run commands.');
  }
  if (!name) return unclear('This item has no name, so Link cannot tell what it does.');
  if (action.type === 'right_click') return SAFE;
  if (action.type === 'double_click' && !TYPEABLE.has(element.role)) {
    return unclear('Double-clicking may open or run this.');
  }
  if (SELECTABLE.has(element.role)) return SAFE;
  const label = name.replace(/\s*\(.*\)$/, '').replace(/\s+(ctrl|alt|shift|cmd)\+.*$/, '');
  if (['button', 'menuitem', 'splitbutton'].includes(element.role) && NAVIGATION.test(label)) {
    return SAFE;
  }
  return unclear('Link is not sure what this does.');
}

function hotkeyRisk(keys: readonly string[], terminal: boolean, focused: UiElement | null): Risk {
  const name = hotkeyName(keys);
  if (terminal && keys.includes('enter')) return critical('This runs a command in a terminal.');
  if (keys.includes('delete') || name === 'meta+backspace') {
    return critical('This may delete something.');
  }
  // Enter and Space press whatever has focus. In a text box they only write.
  if (['enter', 'space'].includes(name) && focused && !TYPEABLE.has(focused.role)) {
    return nameRisk(plain(focused.name)) ?? unclear('This presses the item that has focus.');
  }
  if (keys.length > 1 && keys.includes('enter')) {
    return critical('This often sends a message or submits a form.');
  }
  if (name === 'enter') return unclear('Enter may send or submit something.');
  return SAFE_HOTKEYS.has(name) ? SAFE : unclear('This shortcut may change something.');
}

function assess(input: JudgeInput): Risk {
  const { action, target, window } = input;
  const element = target?.element ?? null;
  const terminal =
    (!!window && isTerminalWindow(window)) || /\bterminal\b/.test(plain(element?.name ?? ''));

  switch (action.type) {
    case 'scroll':
      return SAFE;
    case 'switch_app':
      return SAFE;
    case 'open_app':
      return isTerminalName(action.name)
        ? critical('This opens a terminal, which can run commands.')
        : (nameRisk(plain(action.name)) ?? SAFE);
    case 'type':
      if (terminal) return critical('This types into a terminal, which can run commands.');
      // Enter can send, and Tab followed by a space can press a button.
      if (/[\p{Cc}\u2028\u2029]/u.test(action.text)) {
        return unclear('The text has line breaks or tabs, which may press buttons.');
      }
      if (!element || !TYPEABLE.has(element.role)) {
        return unclear('Link cannot tell where this text will go.');
      }
      return SAFE;
    case 'hotkey':
      return hotkeyRisk(action.keys, terminal, element);
    case 'click':
    case 'double_click':
    case 'right_click':
      if (terminal && action.type !== 'click') {
        return critical('This may paste into a terminal, which can run commands.');
      }
      return clickRisk(action, element);
    case 'drag':
      return (
        [element, input.second?.element]
          .map((item) => (item ? nameRisk(plain(item.name)) : null))
          .find((risk) => risk?.level === 'critical') ??
        unclear('Dragging may move or change something.')
      );
    default:
      return unclear('Link is not sure what this does.');
  }
}

const NEEDS_WINDOW = new Set<Action['type']>(['open_app', 'switch_app']);

/** Decides whether one action may run. The model's own explanation is never an input. */
export function judge(input: JudgeInput): Verdict {
  const { action, target, second, window, blockedApps } = input;
  if (isPassive(action)) return { kind: 'allow' };
  if (input.guide || input.mode === 'guide_only') {
    return { kind: 'deny', reason: 'Link only points and explains in guide mode.' };
  }

  // Any other spelling could slip past the rules for shortcuts below.
  if (action.type === 'hotkey' && normalizeKeys(action.keys)?.join(' ') !== action.keys.join(' ')) {
    return { kind: 'deny', reason: 'Link does not know that shortcut.' };
  }

  if ('name' in action) {
    if (isBlockedName(action.name, blockedApps)) {
      return { kind: 'deny', reason: `${action.name} is on your blocked list.` };
    }
  } else if (!window && !NEEDS_WINDOW.has(action.type)) {
    return { kind: 'deny', reason: 'There is no window to work in.' };
  }

  const windows = [window, target?.window, second?.window].filter((item) => !!item);
  if (windows.some((item) => isBlockedWindow(item, blockedApps))) {
    return { kind: 'deny', reason: 'This app is on your blocked list.' };
  }
  if (windows.some((item) => item.elevated)) {
    return {
      kind: 'deny',
      reason: 'This window runs as administrator, so Link will not act in it.',
    };
  }
  const elsewhere = (item: WindowInfo | null | undefined) =>
    !!item && !!window && item.handle !== window.handle && item.processId !== window.processId;
  if (
    target?.covered ||
    second?.covered ||
    elsewhere(target?.window) ||
    elsewhere(second?.window)
  ) {
    return { kind: 'deny', reason: 'Something is covering the target.' };
  }
  if (target?.element?.isPassword && (action.type === 'type' || action.type === 'hotkey')) {
    return {
      kind: 'deny',
      reason: 'Link does not type into password fields. Please do this part.',
    };
  }

  const risk = assess(input);
  if (risk.level === 'critical') return { kind: 'confirm', critical: true, reason: risk.reason };
  if (risk.level === 'unclear') return { kind: 'confirm', critical: false, reason: risk.reason };
  if (input.mode === 'approve_all' && !input.direct) {
    return { kind: 'confirm', critical: false, reason: 'You approve every action.' };
  }
  return { kind: 'allow' };
}
