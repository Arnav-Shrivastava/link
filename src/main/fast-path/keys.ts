/** The key names that both helpers understand, and the other words people use for them. */
const ALIASES: Record<string, string> = {
  control: 'ctrl',
  option: 'alt',
  command: 'meta',
  cmd: 'meta',
  win: 'meta',
  windows: 'meta',
  super: 'meta',
  esc: 'escape',
  return: 'enter',
  'space bar': 'space',
  spacebar: 'space',
  'back space': 'backspace',
  del: 'delete',
  'page up': 'pageup',
  'page down': 'pagedown',
  'up arrow': 'up',
  'down arrow': 'down',
  'left arrow': 'left',
  'right arrow': 'right',
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
};
const NAMED = new Set([
  ...['ctrl', 'shift', 'alt', 'meta', 'enter', 'escape', 'tab', 'space', 'backspace', 'delete'],
  ...['insert', 'home', 'end', 'pageup', 'pagedown', 'up', 'down', 'left', 'right'],
]);
const MODIFIERS = ['ctrl', 'alt', 'shift', 'meta'];

function normalize(key: string): string | null {
  const text = key.trim().toLowerCase();
  const name = ALIASES[text] ?? text;
  if (NAMED.has(name) || /^f([1-9]|1\d|2[0-4])$/.test(name)) return name;
  return /^[!-~]$/.test(name) ? name : null;
}

/** Puts modifiers first in a fixed order, so that a shortcut has exactly one spelling. */
export function normalizeKeys(keys: readonly string[]): string[] | null {
  const names = keys.map(normalize);
  if (names.length === 0 || names.length > 4 || names.some((name) => name === null)) return null;
  const known = [...new Set(names as string[])];
  const modifiers = MODIFIERS.filter((name) => known.includes(name));
  const others = known.filter((name) => !MODIFIERS.includes(name));
  // Two ordinary keys at once is a sequence, not a shortcut.
  return others.length === 1 || (others.length === 0 && modifiers.length === 1)
    ? [...modifiers, ...others]
    : null;
}

/** Reads "ctrl+s", "control shift t" or "page down". */
export function parseKeys(text: string): string[] | null {
  const whole = normalizeKeys([text]);
  if (whole) return whole;
  let rest = ` ${text.toLowerCase()} `;
  for (const [phrase, name] of Object.entries(ALIASES)) {
    if (phrase.includes(' ')) rest = rest.replace(` ${phrase} `, ` ${name} `);
  }
  return normalizeKeys(
    rest
      .split(/\s*\+\s*|\s+(?:and\s+|plus\s+)?/)
      .map((part) => part.trim())
      .filter(Boolean),
  );
}
