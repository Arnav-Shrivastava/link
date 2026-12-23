/** Thrown inside a task when it is stopped. */
export class Stopped extends Error {
  constructor() {
    super('Stopped');
    this.name = 'Stopped';
  }
}

/** One task: its goal, what the user added along the way, and whatever it is waiting for. */
export class Session {
  readonly actions: string[] = [];
  readonly #abort = new AbortController();
  #additions: string[] = [];
  #resume: (() => void) | null = null;
  #pausing: Promise<void> | null = null;
  #pausedSinceCheck = false;
  #waiting: { kind: 'approval' | 'answer' | 'next'; resolve: (value: string) => void } | null =
    null;

  constructor(
    readonly goal: string,
    readonly guide: boolean,
  ) {}

  get signal(): AbortSignal {
    return this.#abort.signal;
  }

  get paused(): boolean {
    return this.#pausing !== null;
  }

  get waitingFor(): 'approval' | 'answer' | 'next' | null {
    return this.#waiting?.kind ?? null;
  }

  stop(): void {
    this.#abort.abort(new Stopped());
  }

  pause(): void {
    this.#pausedSinceCheck = true;
    this.#pausing ??= new Promise((resolve) => {
      this.#resume = resolve;
    });
  }

  resume(): void {
    this.#resume?.();
    this.#resume = null;
    this.#pausing = null;
  }

  /**
   * Waits while paused. Returns whether there was a pause since the last check, even a finished
   * one, because the user may have changed the screen and Link must look again.
   */
  async checkpoint(): Promise<boolean> {
    this.signal.throwIfAborted();
    while (this.#pausing) await this.#untilStopped(this.#pausing);
    const paused = this.#pausedSinceCheck;
    this.#pausedSinceCheck = false;
    return paused;
  }

  /** A pause that ends at once when the task is stopped. */
  async sleep(ms: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await this.#untilStopped(
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, ms);
        }),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** Waits for the user. Only one thing can be waited for at a time. */
  async waitFor(kind: 'approval' | 'answer' | 'next', also?: Promise<string>): Promise<string> {
    const reply = new Promise<string>((resolve) => {
      this.#waiting = { kind, resolve };
    });
    try {
      return await this.#untilStopped(also ? Promise.race([reply, also]) : reply);
    } finally {
      this.#waiting = null;
    }
  }

  answer(kind: 'approval' | 'answer' | 'next', value: string): boolean {
    if (this.#waiting?.kind !== kind) return false;
    this.#waiting.resolve(value);
    return true;
  }

  add(instruction: string): void {
    this.#additions.push(instruction);
  }

  hasAdditions(): boolean {
    return this.#additions.length > 0;
  }

  takeAdditions(): string[] {
    const taken = this.#additions;
    this.#additions = [];
    return taken;
  }

  async #untilStopped<T>(work: Promise<T>): Promise<T> {
    this.signal.throwIfAborted();
    let onAbort: () => void = () => undefined;
    const stopped = new Promise<never>((_resolve, reject) => {
      onAbort = () => {
        reject(new Stopped());
      };
      this.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      return await Promise.race([work, stopped]);
    } finally {
      this.signal.removeEventListener('abort', onAbort);
    }
  }
}
