import { z } from 'zod';
import { rectSchema } from './geometry';
import { snapshotSchema, uiElementSchema, windowInfoSchema } from './ui-tree';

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
  'blocked_own_window',
  'target_changed',
  'interrupted',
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

const empty = z.strictObject({});
const permission = z.enum(['granted', 'missing', 'not_required']);

export const inspectionSchema = z.strictObject({
  element: uiElementSchema.nullable(),
  /** The window that would receive a click at the target, or that has focus. */
  window: windowInfoSchema.nullable(),
  covered: z.boolean(),
});
export type Inspection = z.infer<typeof inspectionSchema>;

/** The result that each helper method must return. */
export const HELPER_RESULTS = {
  hello: z.strictObject({ platform: z.enum(['windows', 'macos']), elevated: z.boolean() }),
  permissions: z.strictObject({ accessibility: permission, screen_recording: permission }),
  activeWindow: z.strictObject({ window: windowInfoSchema.nullable() }),
  listWindows: z.strictObject({ windows: z.array(windowInfoSchema) }),
  listApps: z.strictObject({ apps: z.array(z.strictObject({ id: z.string(), name: z.string() })) }),
  launchApp: empty,
  focusWindow: empty,
  capture: z.strictObject({ png: z.base64(), bounds: rectSchema }),
  tree: snapshotSchema,
  inspect: inspectionSchema,
  watch: empty,
  click: empty,
  drag: empty,
  scroll: empty,
  type: empty,
  keys: empty,
} as const;
export type HelperMethod = keyof typeof HELPER_RESULTS;
export type HelperErrorCode = z.infer<typeof helperErrorCodeSchema>;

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
