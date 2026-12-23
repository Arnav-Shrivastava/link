import type { Action } from '../../shared/actions';
import type { StepIcon } from '../../shared/task';

const KEY_LABELS: Record<string, string> = {
  meta: 'Win/Cmd',
  pageup: 'Page Up',
  pagedown: 'Page Down',
};
const keyLabel = (key: string) => KEY_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

export const ICONS: Record<Action['type'], StepIcon> = {
  click: 'click',
  double_click: 'click',
  right_click: 'click',
  type: 'type',
  hotkey: 'keys',
  scroll: 'scroll',
  drag: 'drag',
  open_app: 'app',
  switch_app: 'app',
  wait: 'wait',
  point: 'point',
  annotate: 'point',
  ask: 'ask',
  done: 'done',
};

/**
 * Describes an action for people. Names come from the live element, never from the model, so the
 * approval card shows what will really happen.
 */
export function describe(action: Action, name: string | null, secondName: string | null): string {
  const item = name ? `"${name.slice(0, 80)}"` : 'an unnamed item';
  switch (action.type) {
    case 'click':
      return `Click ${item}`;
    case 'double_click':
      return `Double-click ${item}`;
    case 'right_click':
      return `Right-click ${item}`;
    case 'type': {
      const count = action.text.length;
      return `Type ${count} ${count === 1 ? 'character' : 'characters'}${name ? ` into ${item}` : ''}`;
    }
    case 'hotkey':
      return `Press ${action.keys.map(keyLabel).join(' + ')}`;
    case 'scroll':
      return `Scroll ${action.direction}`;
    case 'drag':
      return `Drag ${item} to ${secondName ? `"${secondName.slice(0, 80)}"` : 'another place'}`;
    case 'open_app':
      return `Open ${action.name}`;
    case 'switch_app':
      return `Switch to ${action.name}`;
    case 'wait':
      return 'Wait a moment';
    case 'point':
    case 'annotate':
      return action.label;
    case 'ask':
      return action.question;
    case 'done':
      return action.summary;
  }
}
