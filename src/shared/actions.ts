import { z } from 'zod';
import { pointSchema } from './geometry';

/** An element ID from the latest UI tree, or a fallback point on the virtual desktop. */
export const targetSchema = z.discriminatedUnion('by', [
  z.strictObject({ by: z.literal('element'), id: z.int().positive() }),
  z.strictObject({ by: z.literal('point'), point: pointSchema }),
]);

const label = z.string().min(1).max(120);

/** Every action Link can take. Anything that does not match is rejected, never repaired. */
export const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('click'), target: targetSchema }),
  z.strictObject({ type: z.literal('double_click'), target: targetSchema }),
  z.strictObject({ type: z.literal('right_click'), target: targetSchema }),
  z.strictObject({
    type: z.literal('type'),
    target: targetSchema.nullable(),
    text: z.string().min(1).max(5000),
  }),
  z.strictObject({
    type: z.literal('hotkey'),
    keys: z.array(z.string().min(1).max(20)).min(1).max(4),
  }),
  z.strictObject({
    type: z.literal('scroll'),
    target: targetSchema.nullable(),
    direction: z.enum(['up', 'down', 'left', 'right']),
    amount: z.int().min(1).max(20),
  }),
  z.strictObject({ type: z.literal('drag'), from: targetSchema, to: targetSchema }),
  z.strictObject({ type: z.literal('open_app'), name: z.string().min(1).max(200) }),
  z.strictObject({ type: z.literal('switch_app'), name: z.string().min(1).max(200) }),
  z.strictObject({ type: z.literal('wait'), milliseconds: z.int().min(100).max(10_000) }),
  z.strictObject({ type: z.literal('point'), target: targetSchema, label }),
  z.strictObject({
    type: z.literal('annotate'),
    target: targetSchema,
    shape: z.enum(['box', 'circle', 'arrow']),
    label,
  }),
  z.strictObject({ type: z.literal('ask'), question: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal('done'), summary: z.string().min(1).max(1000) }),
]);

export type Target = z.infer<typeof targetSchema>;
export type Action = z.infer<typeof actionSchema>;

const PASSIVE = new Set<Action['type']>(['wait', 'point', 'annotate', 'ask', 'done']);

/** Passive actions cannot change anything on the computer. They are all that guide mode allows. */
export function isPassive(action: Action): boolean {
  return PASSIVE.has(action.type);
}
