import { z } from 'zod';
import { tool, type Tool } from '../tools/tool';
import type { Google } from './google';

const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
export const emailAddress = z
  .string()
  .max(254)
  .regex(/^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/);

const moment = z.object({ dateTime: z.string().optional(), date: z.string().optional() });
const eventSchema = z.object({
  id: z.string(),
  summary: z.string().optional(),
  location: z.string().optional(),
  status: z.string().optional(),
  transparency: z.string().optional(),
  start: moment.optional(),
  end: moment.optional(),
  attendees: z.array(z.object({ email: z.string().optional() })).optional(),
});
type CalendarEvent = z.infer<typeof eventSchema>;
const listSchema = z.object({ items: z.array(eventSchema).default([]) });

const EVENTS = '/calendars/primary/events';
const DAY_MS = 86_400_000;

const show = (at: Date) =>
  at.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const showDay = (at: Date) =>
  at.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const showTime = (at: Date) => at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** "Fri, May 1: 9:00 AM to 10:00 AM". The day comes first, so that a one-day list can drop it. */
function range({ start, end }: CalendarEvent): string {
  if (start?.date) return `${showDay(new Date(`${start.date}T00:00`))}: all day`;
  if (!start?.dateTime || !end?.dateTime) return 'No time';
  const from = new Date(start.dateTime);
  const to = new Date(end.dateTime);
  const sameDay = from.toDateString() === to.toDateString();
  return `${showDay(from)}: ${showTime(from)} to ${sameDay ? showTime(to) : show(to)}`;
}

function period(from: string, to: string): { start: Date; end: Date } {
  const start = new Date(from);
  const end = new Date(to);
  if (!(end > start)) throw new Error('The end must be after the start.');
  return { start, end };
}

export interface Slot {
  start: Date;
  end: Date;
}

/** Gaps between events, inside working hours. All-day events do not count as busy. */
export function freeSlots(
  events: readonly CalendarEvent[],
  from: Date,
  to: Date,
  minutes: number,
  hours: readonly [number, number] = [9, 18],
): Slot[] {
  const busy = events
    .filter((event) => event.status !== 'cancelled' && event.transparency !== 'transparent')
    .flatMap((event) =>
      event.start?.dateTime && event.end?.dateTime
        ? [{ start: new Date(event.start.dateTime), end: new Date(event.end.dateTime) }]
        : [],
    )
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const slots: Slot[] = [];
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  for (; day < to; day.setDate(day.getDate() + 1)) {
    const at = (hour: number) => new Date(new Date(day).setHours(hour, 0, 0, 0));
    let cursor = new Date(Math.max(at(hours[0]).getTime(), from.getTime()));
    const close = new Date(Math.min(at(hours[1]).getTime(), to.getTime()));
    const add = (end: Date) => {
      if (end.getTime() - cursor.getTime() >= minutes * 60_000) {
        slots.push({ start: new Date(cursor), end: new Date(end) });
      }
    };
    for (const item of busy) {
      if (item.end <= cursor || item.start >= close) continue;
      add(item.start);
      cursor = new Date(Math.max(cursor.getTime(), item.end.getTime()));
    }
    if (cursor < close) add(close);
  }
  return slots;
}

export function calendarTools(google: Google): Tool[] {
  const list = async (start: Date, end: Date, signal: AbortSignal) => {
    if (end.getTime() - start.getTime() > 62 * DAY_MS) {
      throw new Error('Ask for two months or less at a time.');
    }
    const query = new URLSearchParams({
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '100',
    });
    const reply = await google.call('calendar', `${EVENTS}?${query.toString()}`, {
      schema: listSchema,
      signal,
    });
    return reply.items.filter((event) => event.status !== 'cancelled');
  };
  const find = (id: string) =>
    google.call('calendar', `${EVENTS}/${encodeURIComponent(id)}`, {
      schema: eventSchema,
      signal: AbortSignal.timeout(20_000),
    });
  const guests = (event: CalendarEvent) => (event.attendees?.length ?? 0) > 0;
  const updates = (yes: boolean) => `sendUpdates=${yes ? 'all' : 'none'}`;
  const eventId = z.string().min(1).max(1024);

  return [
    tool({
      name: 'calendar_events',
      description: 'Read the user’s calendar between two local times.',
      input: z.strictObject({ from: localTime, to: localTime }),
      risk: 'read',
      // Anyone can send an invitation.
      untrusted: true,
      card: () => ({ title: 'Read your calendar' }),
      run: async ({ from, to }, signal) => {
        const { start, end } = period(from, to);
        const events = await list(start, end, signal);
        return (
          events
            .map((event) =>
              [
                range(event),
                event.summary ?? '(no title)',
                event.location ? `at ${event.location}` : '',
                guests(event) ? `${event.attendees?.length ?? 0} guests` : '',
                `[id ${event.id}]`,
              ]
                .filter(Boolean)
                .join(' | '),
            )
            .join('\n') || 'There are no events.'
        );
      },
    }),
    tool({
      name: 'calendar_free',
      description: 'Find free times between 09:00 and 18:00 that last at least some minutes.',
      input: z.strictObject({
        from: localTime,
        to: localTime,
        minutes: z.int().min(5).max(540),
      }),
      risk: 'read',
      card: () => ({ title: 'Look for free time in your calendar' }),
      run: async ({ from, to, minutes }, signal) => {
        const { start, end } = period(from, to);
        // Only times are returned, so nothing that other people wrote gets through.
        return (
          freeSlots(await list(start, end, signal), start, end, minutes)
            .slice(0, 30)
            .map((slot) => `${show(slot.start)} to ${show(slot.end)}`)
            .join('\n') || 'There is no free time that long.'
        );
      },
    }),
    tool({
      name: 'calendar_create',
      description: 'Create an event. Guests receive an invitation by email.',
      input: z.strictObject({
        title: z.string().min(1).max(300),
        start: localTime,
        end: localTime,
        location: z.string().max(300).nullable(),
        notes: z.string().max(2000).nullable(),
        guests: z.array(emailAddress).max(20),
      }),
      risk: 'critical',
      reason: 'This changes your calendar.',
      egress: true,
      card: (input) => {
        const { start, end } = period(input.start, input.end);
        return {
          title: `Create "${input.title}"`,
          app: 'Google Calendar',
          detail: [
            `${show(start)} to ${show(end)}`,
            input.location && `Place: ${input.location}`,
            input.guests.length > 0 && `Invites: ${input.guests.join(', ')}`,
            input.notes && `Notes: ${input.notes}`,
          ]
            .filter(Boolean)
            .join('\n'),
        };
      },
      run: async (input, signal) => {
        const { start, end } = period(input.start, input.end);
        await google.call('calendar', `${EVENTS}?${updates(input.guests.length > 0)}`, {
          method: 'POST',
          json: {
            summary: input.title,
            start: { dateTime: start.toISOString() },
            end: { dateTime: end.toISOString() },
            ...(input.location ? { location: input.location } : {}),
            ...(input.notes ? { description: input.notes } : {}),
            attendees: input.guests.map((email) => ({ email })),
          },
          signal,
        });
        return `Done. Created "${input.title}".`;
      },
    }),
    tool({
      name: 'calendar_move',
      description: 'Move an event to a new time, by its id.',
      input: z.strictObject({ id: eventId, start: localTime, end: localTime }),
      risk: 'critical',
      reason: 'This changes your calendar.',
      egress: true,
      card: async (input) => {
        const event = await find(input.id);
        const { start, end } = period(input.start, input.end);
        return {
          title: `Move "${event.summary ?? '(no title)'}"`,
          app: 'Google Calendar',
          detail: `From: ${range(event)}\nTo: ${show(start)} to ${show(end)}${guests(event) ? '\nGuests are told by email.' : ''}`,
        };
      },
      run: async (input, signal) => {
        const { start, end } = period(input.start, input.end);
        await google.call(
          'calendar',
          `${EVENTS}/${encodeURIComponent(input.id)}?${updates(true)}`,
          {
            method: 'PATCH',
            json: {
              start: { dateTime: start.toISOString() },
              end: { dateTime: end.toISOString() },
            },
            signal,
          },
        );
        return 'Done. The event has moved.';
      },
    }),
    tool({
      name: 'calendar_delete',
      description: 'Delete an event, by its id.',
      input: z.strictObject({ id: eventId }),
      risk: 'critical',
      reason: 'This deletes an event.',
      egress: true,
      card: async ({ id }) => {
        const event = await find(id);
        return {
          title: `Delete "${event.summary ?? '(no title)'}"`,
          app: 'Google Calendar',
          detail: `${range(event)}${guests(event) ? '\nGuests are told by email.' : ''}`,
        };
      },
      run: async ({ id }, signal) => {
        await google.call('calendar', `${EVENTS}/${encodeURIComponent(id)}?${updates(true)}`, {
          method: 'DELETE',
          signal,
        });
        return 'Done. The event is deleted.';
      },
    }),
  ];
}
