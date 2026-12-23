import { z } from 'zod';

const short = z.string().trim().min(1).max(200);
const minutes = z.int().min(1).max(480);

export const routineStepSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('open_app'), name: short }),
  z.strictObject({ kind: z.literal('focus'), minutes, breakMinutes: z.int().min(0).max(60) }),
  z.strictObject({ kind: z.literal('timer'), label: short, minutes }),
  z.strictObject({ kind: z.literal('music'), query: z.string().trim().max(200) }),
  z.strictObject({ kind: z.literal('pause_music') }),
  z.strictObject({ kind: z.literal('task'), title: short }),
  z.strictObject({
    kind: z.literal('home'),
    entity: z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/),
    action: z.string().regex(/^[a-z_]{1,60}$/),
  }),
]);

export const routineSchema = z.strictObject({
  id: z.string(),
  name: z.string().trim().min(1).max(60),
  steps: z.array(routineStepSchema).min(1).max(20),
});
export type Routine = z.infer<typeof routineSchema>;
export type RoutineStep = z.infer<typeof routineStepSchema>;
