import type { Outcome } from '../../shared/ipc';
import { errorText } from '../core/redact';

export const OK: Outcome = { ok: true };

/** Turns a thrown error into a message for the window. */
export async function outcomeOf(work: () => unknown): Promise<Outcome> {
  try {
    await work();
    return OK;
  } catch (error) {
    return { ok: false, message: errorText(error) };
  }
}
