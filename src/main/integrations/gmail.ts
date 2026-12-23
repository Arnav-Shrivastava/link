import { z } from 'zod';
import { tool, type Tool } from '../tools/tool';
import { emailAddress } from './calendar';
import type { Google } from './google';

const headerSchema = z.object({ name: z.string(), value: z.string() });
interface Part {
  mimeType?: string | undefined;
  filename?: string | undefined;
  headers?: { name: string; value: string }[] | undefined;
  body?: { data?: string | undefined } | undefined;
  parts?: Part[] | undefined;
}
const partSchema: z.ZodType<Part> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    headers: z.array(headerSchema).optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(partSchema).optional(),
  }),
);
const messageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  snippet: z.string().default(''),
  labelIds: z.array(z.string()).default([]),
  payload: partSchema.optional(),
});
type Message = z.infer<typeof messageSchema>;
const listSchema = z.object({ messages: z.array(z.object({ id: z.string() })).default([]) });

const header = (message: Message, name: string) =>
  message.payload?.headers?.find((item) => item.name.toLowerCase() === name)?.value ?? '';

/** Turns HTML into readable text. Hidden text may remain, which is why email is untrusted. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

export function bodyText(part: Part | undefined): string {
  const all = (item: Part): Part[] => [item, ...(item.parts ?? []).flatMap(all)];
  const parts = part ? all(part).filter((item) => !item.filename && item.body?.data) : [];
  const read = (type: string) =>
    parts
      .filter((item) => item.mimeType === type)
      .map((item) => Buffer.from(item.body?.data ?? '', 'base64url').toString('utf8'))
      .join('\n');
  return read('text/plain').trim() || htmlToText(read('text/html'));
}

export interface Outgoing {
  to: string[];
  subject: string;
  body: string;
  inReplyTo: string | null;
}

/** Builds the message. A line break in a header could add hidden recipients, so it is refused. */
export function buildMessage({ to, subject, body, inReplyTo }: Outgoing): string {
  for (const value of [...to, subject, inReplyTo ?? '']) {
    if (/[\r\n\0]/.test(value)) throw new Error('A header cannot contain a line break.');
  }
  const word = (text: string) =>
    /^[ -~]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`;
  const lines = [
    `To: ${to.join(', ')}`,
    `Subject: ${word(subject)}`,
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    (
      Buffer.from(body)
        .toString('base64')
        .match(/.{1,76}/g) ?? []
    ).join('\r\n'),
  ];
  return Buffer.from(lines.join('\r\n')).toString('base64url');
}

const messageId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const outgoing = z.strictObject({
  to: z.array(emailAddress).min(1).max(10),
  subject: z.string().min(1).max(300),
  body: z.string().min(1).max(20_000),
  /** The message that this answers, or null for a new conversation. */
  replyToId: messageId.nullable(),
});

export function mailReadTools(google: Google): Tool[] {
  const get = (id: string, format: string, signal: AbortSignal) =>
    google.call('gmail', `/messages/${id}?${format}`, { schema: messageSchema, signal });
  return [
    tool({
      name: 'email_list',
      description:
        'List emails with sender, subject and first words. `query` uses Gmail search, such as "is:unread in:inbox newer_than:2d".',
      input: z.strictObject({ query: z.string().max(300), limit: z.int().min(1).max(25) }),
      risk: 'read',
      untrusted: true,
      card: ({ query }) => ({ title: `Look for emails: ${query || 'newest'}`, app: 'Gmail' }),
      run: async ({ query, limit }, signal) => {
        const search = new URLSearchParams({ q: query, maxResults: String(limit) });
        const { messages } = await google.call('gmail', `/messages?${search.toString()}`, {
          schema: listSchema,
          signal,
        });
        const format =
          'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date';
        const found = await Promise.all(messages.map(({ id }) => get(id, format, signal)));
        return (
          found
            .map((message) =>
              [
                `id ${message.id}${message.labelIds.includes('UNREAD') ? ' (unread)' : ''}`,
                `From: ${header(message, 'from')}`,
                `Subject: ${header(message, 'subject')}`,
                `Date: ${header(message, 'date')}`,
                htmlToText(message.snippet),
              ].join('\n'),
            )
            .join('\n\n') || 'No emails match.'
        );
      },
    }),
    tool({
      name: 'email_read',
      description: 'Read one email in full, by its id.',
      input: z.strictObject({ id: messageId }),
      risk: 'read',
      untrusted: true,
      card: () => ({ title: 'Read an email', app: 'Gmail' }),
      run: async ({ id }, signal) => {
        const message = await get(id, 'format=full', signal);
        return [
          ...['from', 'to', 'subject', 'date'].map((name) => `${name}: ${header(message, name)}`),
          '',
          bodyText(message.payload) || message.snippet,
        ].join('\n');
      },
    }),
  ];
}

export function mailSendTools(google: Google): Tool[] {
  const prepare = async (input: z.infer<typeof outgoing>, signal: AbortSignal) => {
    let thread: { threadId: string; inReplyTo: string } | null = null;
    if (input.replyToId && google.allows('readMail')) {
      const message = await google.call(
        'gmail',
        `/messages/${input.replyToId}?format=metadata&metadataHeaders=Message-ID`,
        { schema: messageSchema, signal },
      );
      const id = header(message, 'message-id').trim();
      // This header comes from the sender, so use it only if it has the normal form.
      if (/^<[^\s<>]{1,500}>$/.test(id)) thread = { threadId: message.threadId, inReplyTo: id };
    }
    const raw = buildMessage({ ...input, inReplyTo: thread?.inReplyTo ?? null });
    return { raw, ...(thread ? { threadId: thread.threadId } : {}) };
  };
  const card = (verb: string) => (input: z.infer<typeof outgoing>) => ({
    title: `${verb} "${input.subject}" to ${input.to.join(', ')}`,
    app: 'Gmail',
    detail: input.body,
  });
  return [
    tool({
      name: 'email_draft',
      description: 'Save a draft in Gmail. It is not sent.',
      input: outgoing,
      risk: 'critical',
      reason: 'This saves a draft in your Gmail account.',
      card: card('Save a draft of'),
      run: async (input, signal) => {
        const message = await prepare(input, signal);
        await google.call('gmail', '/drafts', { method: 'POST', json: { message }, signal });
        return 'Done. The draft is in Gmail. It was not sent.';
      },
    }),
    tool({
      name: 'email_send',
      description: 'Send an email. Use only when the user asked to send, otherwise save a draft.',
      input: outgoing,
      risk: 'critical',
      reason: 'This sends an email. It cannot be undone.',
      egress: true,
      card: card('Send'),
      run: async (input, signal) => {
        const message = await prepare(input, signal);
        await google.call('gmail', '/messages/send', { method: 'POST', json: message, signal });
        return `Done. Sent to ${input.to.join(', ')}.`;
      },
    }),
  ];
}
