import { z } from 'zod';
import { readJson } from './json-file';

const price = z.number().nonnegative();
const fileSchema = z.object({
  models: z.record(
    z.string(),
    z.object({
      input: price,
      cachedInput: price,
      cacheWrite: price.optional(),
      output: price,
    }),
  ),
});

export interface TokenUsage {
  input: number;
  /** Parts of `input` that are billed at their own rates. */
  cached: number;
  cacheWrite: number;
  output: number;
}

export const addUsage = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  cached: a.cached + b.cached,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  output: a.output + b.output,
});

/** An estimate in dollars, or null for a model that is not in the price file. */
export function estimateCost(path: string, model: string, usage: TokenUsage): number | null {
  const parsed = fileSchema.safeParse(readJson(path));
  const rates = parsed.success ? parsed.data.models[model] : undefined;
  if (!rates) return null;
  const plain = Math.max(0, usage.input - usage.cached - usage.cacheWrite);
  return (
    (plain * rates.input +
      usage.cached * rates.cachedInput +
      usage.cacheWrite * (rates.cacheWrite ?? rates.input) +
      usage.output * rates.output) /
    1_000_000
  );
}
