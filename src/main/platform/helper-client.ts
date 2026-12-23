import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { z } from 'zod';
import {
  HELPER_RESULTS,
  parseHelperLine,
  PROTOCOL_VERSION,
  type HelperErrorCode,
  type HelperMethod,
} from '../../shared/helper-protocol';

export class HelperError extends Error {
  constructor(
    readonly code: HelperErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'HelperError';
  }
}

interface Pending {
  method: HelperMethod;
  resolve: (value: unknown) => void;
  reject: (error: HelperError) => void;
  timer: NodeJS.Timeout;
}

type HelperEvent = 'user_mouse_moved' | 'escape_pressed';

/** Talks to the native helper over JSON lines. Starts it on first use and after a crash. */
export class HelperClient {
  #child: ChildProcessWithoutNullStreams | null = null;
  #nextId = 1;
  #disposed = false;
  readonly #pending = new Map<number, Pending>();

  constructor(
    private readonly command: string,
    private readonly args: readonly string[],
    private readonly onEvent: (event: HelperEvent) => void,
  ) {}

  request<M extends HelperMethod>(
    method: M,
    params: Record<string, unknown> = {},
    timeoutMs = 20_000,
  ): Promise<z.infer<(typeof HELPER_RESULTS)[M]>> {
    return new Promise((resolve, reject) => {
      if (this.#disposed) {
        reject(new HelperError('internal', 'Link is closing.'));
        return;
      }
      const child = this.#child ?? this.#start();
      const id = this.#nextId++;
      const timer = setTimeout(() => {
        // A helper that has stopped answering cannot be trusted to stop on Esc either.
        this.#fail('The screen helper did not answer in time.');
      }, timeoutMs);
      this.#pending.set(id, {
        method,
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      child.stdin.write(`${JSON.stringify({ v: PROTOCOL_VERSION, id, method, params })}\n`);
    });
  }

  dispose(): void {
    this.#disposed = true;
    this.#fail('Link is closing.');
  }

  #start(): ChildProcessWithoutNullStreams {
    const child = spawn(this.command, this.args, { windowsHide: true });
    this.#child = child;
    const ended = () => {
      if (this.#child === child) this.#fail('The screen helper stopped.');
    };
    child.on('error', ended);
    child.on('exit', ended);
    child.stdin.on('error', ended);
    child.stderr.resume();
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (this.#child === child) this.#receive(line);
    });
    return child;
  }

  #receive(line: string): void {
    const message = parseHelperLine(line);
    if (!message) return;
    if ('event' in message) {
      this.onEvent(message.event);
      return;
    }
    const pending = this.#pending.get(message.id);
    if (!pending) return;
    this.#pending.delete(message.id);
    clearTimeout(pending.timer);
    if (!message.ok) {
      pending.reject(new HelperError(message.error.code, message.error.message));
      return;
    }
    const result = HELPER_RESULTS[pending.method].safeParse(message.result);
    if (result.success) pending.resolve(result.data);
    else pending.reject(new HelperError('internal', 'The screen helper sent an unexpected reply.'));
  }

  #fail(message: string): void {
    const child = this.#child;
    this.#child = null;
    child?.kill();
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new HelperError('internal', message));
    }
    this.#pending.clear();
  }
}
