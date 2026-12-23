import { utilityProcess, type UtilityProcess } from 'electron';
import workerPath from './worker?modulePath';

const TIMEOUT_MS = 30_000;

/** Turns speech into text on this computer. The recognizer starts on first use. */
export class LocalSpeech {
  #worker: UtilityProcess | null = null;
  #nextId = 1;
  readonly #pending = new Map<number, (text: string | null) => void>();

  constructor(private readonly modelPath: string) {}

  async transcribe(samples: Float32Array): Promise<string> {
    const worker = this.#worker ?? this.#start();
    const id = this.#nextId++;
    const text = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        this.stop();
      }, TIMEOUT_MS);
      this.#pending.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      worker.postMessage({ id, samples });
    });
    if (text === null) throw new Error('Speech recognition failed. Try again or type instead.');
    return text.trim();
  }

  stop(): void {
    this.#worker?.kill();
    this.#worker = null;
    for (const finish of this.#pending.values()) finish(null);
    this.#pending.clear();
  }

  #start(): UtilityProcess {
    const worker = utilityProcess.fork(workerPath, [this.modelPath], { stdio: 'ignore' });
    this.#worker = worker;
    worker.on('message', (message: { id: number; text: string | null }) => {
      const finish = this.#pending.get(message.id);
      this.#pending.delete(message.id);
      finish?.(message.text);
    });
    worker.on('exit', () => {
      if (this.#worker === worker) this.stop();
    });
    return worker;
  }
}
