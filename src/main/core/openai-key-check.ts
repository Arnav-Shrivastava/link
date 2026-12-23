import { z } from 'zod';
import type { Outcome } from '../../shared/ipc';

const listSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

/** Checks a key by listing models, which costs nothing. The key is never part of a message. */
export async function checkKey(
  baseUrl: string,
  key: string,
  model: string,
  request: typeof fetch = fetch,
): Promise<Outcome> {
  let response: Response;
  try {
    response = await request(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, message: 'Could not reach OpenAI. Check your connection and try again.' };
  }
  if (response.status === 401) {
    return {
      ok: false,
      message: 'OpenAI did not accept this key. Check that you copied all of it.',
    };
  }
  if (!response.ok) {
    return { ok: false, message: `OpenAI could not check the key (error ${response.status}).` };
  }
  const parsed = listSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { ok: false, message: 'OpenAI sent an unexpected reply. Try again.' };
  if (!parsed.data.data.some((entry) => entry.id === model)) {
    return { ok: false, message: `This key works, but it has no access to ${model}.` };
  }
  return { ok: true };
}
