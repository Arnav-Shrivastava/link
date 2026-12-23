import { z } from 'zod';
import { actionSchema, isPassive, type Action } from '../../shared/actions';
import type { Rect } from '../../shared/geometry';

export const TOOL_NAME = 'next_step';

/** What the model returns: one action, with points in pixels of the screenshot it was sent. */
export const stepSchema = z.strictObject({
  /** For the model's own memory. Never shown as fact and never used for safety decisions. */
  note: z.string().max(500),
  action: actionSchema,
});
export type ModelStep = z.infer<typeof stepSchema>;

export type Json = { [key: string]: Json } | Json[] | string | number | boolean | null;

/** Rewrites zod's JSON Schema into the subset that strict function tools accept. */
export function toStrict(node: Json): Json {
  if (Array.isArray(node)) return node.map(toStrict);
  if (node === null || typeof node !== 'object') return node;
  const result: Record<string, Json> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === '$schema') continue;
    if (key === 'const') {
      result['type'] = 'string';
      result['enum'] = [value];
    } else if (key === 'oneOf') result['anyOf'] = toStrict(value);
    // Zod's safe-integer limits add nothing for the model.
    else if ((key === 'minimum' || key === 'maximum') && Math.abs(Number(value)) > 1e15) continue;
    else if (key === 'properties') {
      result[key] = Object.fromEntries(
        Object.entries(value as Record<string, Json>).map(([name, item]) => [name, toStrict(item)]),
      );
    } else result[key] = toStrict(value);
  }
  return result;
}

/** In guide mode the model is not even offered actions that change something. */
export function toolFor(guide: boolean) {
  const options = actionSchema.options.filter(
    (option) => !guide || isPassive({ type: option.shape.type.value } as Action),
  );
  const schema = z.strictObject({ note: z.string().max(500), action: z.union(options) });
  return {
    type: 'function' as const,
    name: TOOL_NAME,
    description: 'Take exactly one next step.',
    strict: true,
    parameters: toStrict(z.toJSONSchema(schema) as Json),
  };
}

export interface ImageFrame {
  /** Size of the image that the model saw. */
  width: number;
  height: number;
  /** Desktop area that the image covers. */
  bounds: Rect;
}

/** Converts screenshot points to desktop points. Null if any point is outside the image. */
export function toDesktop(action: Action, frame: ImageFrame | null): Action | null {
  const convert = (value: unknown): unknown => {
    if (value === null || typeof value !== 'object') return value;
    if ('by' in value && value.by === 'point' && 'point' in value) {
      const { x, y } = value.point as { x: number; y: number };
      if (!frame || x < 0 || y < 0 || x >= frame.width || y >= frame.height) {
        throw new RangeError('outside');
      }
      return {
        by: 'point',
        point: {
          x: frame.bounds.x + Math.floor(((x + 0.5) * frame.bounds.width) / frame.width),
          y: frame.bounds.y + Math.floor(((y + 0.5) * frame.bounds.height) / frame.height),
        },
      };
    }
    return value;
  };
  try {
    return Object.fromEntries(
      Object.entries(action).map(([key, value]) => [key, convert(value)]),
    ) as Action;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
