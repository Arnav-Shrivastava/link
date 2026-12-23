import { z } from 'zod';

/** All platform coordinates are physical pixels on the virtual desktop; they can be negative. */
export const pointSchema = z.strictObject({ x: z.int(), y: z.int() });
export const rectSchema = z.strictObject({
  x: z.int(),
  y: z.int(),
  width: z.int().nonnegative(),
  height: z.int().nonnegative(),
});

export type Point = z.infer<typeof pointSchema>;
export type Rect = z.infer<typeof rectSchema>;
