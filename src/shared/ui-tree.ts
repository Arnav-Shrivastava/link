import { z } from 'zod';
import { rectSchema } from './geometry';

export const uiElementSchema = z.strictObject({
  /** Valid only for the snapshot it came from. */
  id: z.int().positive(),
  parentId: z.int().positive().nullable(),
  role: z.string().max(100),
  name: z.string().max(500),
  /** Field text, or on/off for a switch. Always null for password fields. */
  value: z.string().max(500).nullable(),
  bounds: rectSchema,
  enabled: z.boolean(),
  focused: z.boolean(),
  isPassword: z.boolean(),
});

export const windowInfoSchema = z.strictObject({
  handle: z.string().min(1),
  title: z.string(),
  appName: z.string(),
  processId: z.int().nonnegative(),
  bounds: rectSchema,
  /** True when the window has higher privileges than Link, or when that cannot be determined. */
  elevated: z.boolean(),
});

export const snapshotSchema = z.strictObject({
  snapshotId: z.string().min(1),
  window: windowInfoSchema,
  elements: z.array(uiElementSchema).max(2000),
  /** True when elements were left out, so the tree is not a complete picture. */
  truncated: z.boolean(),
});

export type UiElement = z.infer<typeof uiElementSchema>;
export type WindowInfo = z.infer<typeof windowInfoSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
