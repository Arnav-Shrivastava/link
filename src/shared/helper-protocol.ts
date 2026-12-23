import { z } from 'zod';

/**
 * Wire format shared by the Windows (C#) and macOS (Swift) helpers: one JSON object per line.
 * The helper answers each request with a response carrying the same ID, and may send events.
 */
export const PROTOCOL_VERSION = 1;

export const helperErrorCodeSchema = z.enum([
  'invalid_request',
  'not_found',
  'stale_snapshot',
  'permission_missing',
  'blocked_password_field',
  'blocked_elevated_window',
  'blocked_secure_input',
  'internal',
]);

export const helperRequestSchema = z.strictObject({
  v: z.literal(PROTOCOL_VERSION),
  id: z.int().positive(),
  method: z.string().min(1),
  params: z.record(z.string(), z.unknown()),
});

export const helperMessageSchema = z.union([
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    id: z.int().positive(),
    ok: z.literal(true),
    result: z.unknown(),
  }),
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    id: z.int().positive(),
    ok: z.literal(false),
    error: z.strictObject({ code: helperErrorCodeSchema, message: z.string() }),
  }),
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    event: z.enum(['user_mouse_moved', 'escape_pressed']),
  }),
]);

export type HelperRequest = z.infer<typeof helperRequestSchema>;
export type HelperMessage = z.infer<typeof helperMessageSchema>;

/** Parses one line from a helper. Returns null for anything malformed. */
export function parseHelperLine(line: string): HelperMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  const parsed = helperMessageSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
