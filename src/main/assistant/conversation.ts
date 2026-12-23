import type { ChatTurn } from '../../shared/assistant';
import type { Source } from '../../shared/task';
import { newId } from '../core/store';

const KEEP = 6;
const EXPIRES_MS = 20 * 60_000;

/**
 * Recent questions and answers, so that follow-ups make sense. Kept in memory only. An answer
 * based on untrusted content is untrusted itself, and so is every later turn that can see it.
 */
export class Conversation {
  #turns: (ChatTurn & { at: number; taint: string | null })[] = [];

  constructor(
    private readonly onChange: () => void = () => undefined,
    private readonly now: () => number = Date.now,
  ) {}

  get turns(): ChatTurn[] {
    return this.#turns.map(({ id, user, reply, sources }) => ({ id, user, reply, sources }));
  }

  /** What the model may see. Older turns stay visible in the window but are not sent again. */
  recent(): { user: string; reply: string; taint: string | null }[] {
    const since = this.now() - EXPIRES_MS;
    return this.#turns.filter((turn) => turn.at >= since).slice(-KEEP);
  }

  add(user: string, reply: string, sources: Source[], taint: string | null): void {
    const turn = { id: newId(), user, reply, sources, taint, at: this.now() };
    this.#turns = [...this.#turns, turn].slice(-50);
    this.onChange();
  }

  clear(): void {
    this.#turns = [];
    this.onChange();
  }
}
