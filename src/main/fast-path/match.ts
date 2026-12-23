const ALIASES: Record<string, string> = {
  'vs code': 'visual studio code',
  vscode: 'visual studio code',
  explorer: 'file explorer',
  files: 'file explorer',
  'task manager': 'task manager',
  'google chrome': 'google chrome',
};

const clean = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();

/** Finds the best match for a spoken name, or null when nothing clearly matches. */
export function matchName<T>(
  wanted: string,
  items: readonly T[],
  nameOf: (item: T) => string,
): T | null {
  const query = ALIASES[clean(wanted)] ?? clean(wanted);
  if (!query) return null;
  let best: { item: T; score: number; length: number } | null = null;
  for (const item of items) {
    const name = clean(nameOf(item));
    if (/^(uninstall|remove)\b/.test(name)) continue;
    const joined = name.replaceAll(' ', '') === query.replaceAll(' ', '');
    const score = name === query || joined ? 3 : ` ${name} `.includes(` ${query} `) ? 2 : 0;
    if (score === 0) continue;
    // The shortest name is the app itself rather than one of its extras.
    if (!best || score > best.score || (score === best.score && name.length < best.length)) {
      best = { item, score, length: name.length };
    }
  }
  return best?.item ?? null;
}
