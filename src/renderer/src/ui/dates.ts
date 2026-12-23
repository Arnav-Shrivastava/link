const pad = (value: number) => String(value).padStart(2, '0');

/** A local date such as 2026-05-31. */
export const dayOf = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const clock = (at: string | Date): string =>
  new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "Today", "Tomorrow", "Yesterday", or a short date. */
export function dayName(day: string, now = new Date()): string {
  const near = (offset: number) =>
    dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  if (day === near(0)) return 'Today';
  if (day === near(1)) return 'Tomorrow';
  if (day === near(-1)) return 'Yesterday';
  const date = new Date(`${day}T00:00`);
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

export const moment = (at: string): string => `${dayName(dayOf(new Date(at)))}, ${clock(at)}`;

/** The same, for the middle of a line: "today, 4:07 PM". */
export const momentInline = (at: string): string =>
  moment(at).replace(/^(Today|Tomorrow|Yesterday)/, (word) => word.toLowerCase());
