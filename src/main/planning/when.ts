import type { Reminder } from '../../shared/assistant';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const NUMBERS: Record<string, number> = {
  ...{ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 },
  ...{ nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, sixty: 60, ninety: 90 },
  ...{ 'twenty-five': 25, 'twenty five': 25, 'forty-five': 45, 'forty five': 45, half: 0.5 },
};
const COUNT = `\\d+(?:\\.\\d+)?|${Object.keys(NUMBERS)
  .sort((a, b) => b.length - a.length)
  .join('|')}`;
const UNIT = 'seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?';
const DURATION = new RegExp(`^(${COUNT})(?:\\s+an)?[\\s-]*(${UNIT})$`, 'i');

export interface When {
  at: Date;
  repeat: Reminder['repeat'];
}

/** Reads "5 minutes", "half an hour" or "1.5 hours" as minutes. */
export function parseMinutes(text: string): number | null {
  const [, count = '', unit = ''] = DURATION.exec(text.trim()) ?? [];
  const value = NUMBERS[count.toLowerCase()] ?? Number(count || NaN);
  if (!(value > 0)) return null;
  const size = /^s/i.test(unit) ? 1 / 60 : /^m/i.test(unit) ? 1 : /^h/i.test(unit) ? 60 : 0;
  if (size) return value * size;
  return /^d/i.test(unit) ? value * 1440 : value * 10_080;
}

function parseClock(text: string): { hours: number; minutes: number } | null {
  if (/^noon$/i.test(text)) return { hours: 12, minutes: 0 };
  if (/^midnight$/i.test(text)) return { hours: 0, minutes: 0 };
  const match = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(text);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const half = match[3]?.toLowerCase().charAt(0);
  if (half && (hours < 1 || hours > 12)) return null;
  if (half === 'p' && hours < 12) hours += 12;
  if (half === 'a' && hours === 12) hours = 0;
  return hours < 24 && minutes < 60 ? { hours, minutes } : null;
}

/** Reads a complete phrase such as "tomorrow at 9" or "every weekday at 8:30". */
export function parseWhen(input: string, now: Date): When | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const after = /^in (.+)$/.exec(text)?.[1];
  if (after) {
    const minutes = parseMinutes(after);
    return minutes === null
      ? null
      : { at: new Date(now.getTime() + minutes * 60_000), repeat: 'none' };
  }

  const match =
    /^(?:(every day|daily|every weekday|every (?:week on )?(?:sun|mon|tues|wednes|thurs|fri|satur)day|today|tonight|tomorrow|(?:on |next )?(?:sun|mon|tues|wednes|thurs|fri|satur)day)\s*)?(?:(?:at |by )?(\d.*|noon|midnight))?$/.exec(
      text,
    );
  const [, day, time] = match ?? [];
  if (!match || (!day && !time)) return null;
  const clock = time ? parseClock(time) : { hours: day === 'tonight' ? 20 : 9, minutes: 0 };
  if (!clock) return null;

  const at = new Date(now);
  at.setHours(clock.hours, clock.minutes, 0, 0);
  const later = (days: number) => {
    at.setDate(at.getDate() + days);
  };
  const weekday = DAYS.findIndex((name) => day?.endsWith(name));
  const every = day?.startsWith('every') === true || day === 'daily';

  if (day === 'tomorrow') later(1);
  else if (weekday >= 0) {
    later((weekday - at.getDay() + 7) % 7);
    if (at <= now) later(7);
  } else if (day === 'today' || day === 'tonight') {
    if (at <= now) return null;
  } else if (at <= now) {
    // "At 5" in the morning means this afternoon if it is already past five.
    const afternoon = !/[ap]/.test(time ?? '') && clock.hours < 12 && !every;
    if (afternoon) at.setHours(clock.hours + 12);
    if (at <= now) {
      at.setHours(clock.hours);
      later(1);
    }
  }
  const repeat = !every
    ? 'none'
    : weekday >= 0
      ? 'weekly'
      : day === 'every weekday'
        ? 'weekdays'
        : 'daily';
  while (repeat === 'weekdays' && [0, 6].includes(at.getDay())) later(1);
  return { at, repeat };
}

/** The first time after `now`, keeping the local clock time across daylight saving changes. */
export function nextRepeat(at: Date, repeat: Reminder['repeat'], now: Date): Date | null {
  if (repeat === 'none') return null;
  const next = new Date(at);
  do {
    next.setDate(next.getDate() + (repeat === 'weekly' ? 7 : 1));
  } while (next <= now || (repeat === 'weekdays' && [0, 6].includes(next.getDay())));
  return next;
}
