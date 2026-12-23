import { z } from 'zod';
import { readJson } from './json-file';

const price = z.number().nonnegative();
const fileSchema = z.object({
  webSearchPerCall: price.optional(),
  transcriptionPerMinute: price.optional(),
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

type Rates = z.infer<typeof fileSchema>['models'][string];

const costOf = (rates: Rates, usage: TokenUsage): number =>
  (Math.max(0, usage.input - usage.cached - usage.cacheWrite) * rates.input +
    usage.cached * rates.cachedInput +
    usage.cacheWrite * (rates.cacheWrite ?? rates.input) +
    usage.output * rates.output) /
  1_000_000;

/** An estimate in dollars, or null for a model that is not in the price file. */
export function estimateCost(path: string, model: string, usage: TokenUsage): number | null {
  const parsed = fileSchema.safeParse(readJson(path));
  const rates = parsed.success ? parsed.data.models[model] : undefined;
  return rates ? costOf(rates, usage) : null;
}

/** Used when the price file cannot be read, so that the spending caps still work. */
const FALLBACK: Rates = { input: 10, cachedInput: 10, output: 50 };

/**
 * What a request counts towards the spending caps. A model that is not in the price file is
 * charged at the highest listed rate, because a cap that ignores it would be no cap.
 */
export function chargeFor(path: string, model: string, usage: TokenUsage, searches = 0): number {
  const file = fileSchema.safeParse(readJson(path)).data;
  const highest = Object.values(file?.models ?? {}).reduce<Rates>(
    (top, rates) => (rates.output > top.output ? rates : top),
    { input: 0, cachedInput: 0, output: 0 },
  );
  const rates = file?.models[model] ?? (highest.output > 0 ? highest : FALLBACK);
  return costOf(rates, usage) + searches * (file?.webSearchPerCall ?? 0.025);
}

export function transcriptionCharge(path: string, seconds: number): number {
  const file = fileSchema.safeParse(readJson(path)).data;
  return (seconds / 60) * (file?.transcriptionPerMinute ?? 0.01);
}
