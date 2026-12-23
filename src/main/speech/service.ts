import type { SpeechView } from '../../shared/ipc';
import type { Settings } from '../../shared/settings';
import { errorText } from '../core/redact';
import { LocalSpeech } from './local';
import { MODEL_BYTES, SpeechModelStore } from './model';
import { transcribeWithOpenAi } from './openai';

export class SpeechService {
  readonly #store: SpeechModelStore;
  readonly #local: LocalSpeech;
  #progress: number | null = null;
  #message: string | null = null;

  constructor(
    folder: string,
    private readonly baseUrl: string,
    private readonly readKey: () => Promise<string | null>,
    private readonly onChange: () => void,
    /** Checked before OpenAI is asked, and told the length afterwards. */
    private readonly budget: { check(): void; addSeconds(seconds: number): void },
  ) {
    this.#store = new SpeechModelStore(folder);
    this.#local = new LocalSpeech(this.#store.path);
  }

  get view(): SpeechView {
    const installed = this.#store.isInstalled();
    return {
      state:
        this.#progress !== null
          ? 'downloading'
          : installed
            ? 'ready'
            : this.#message
              ? 'error'
              : 'missing',
      progress: this.#progress ?? 0,
      sizeMb: Math.round(MODEL_BYTES / 1_000_000),
      message: this.#message,
    };
  }

  async install(): Promise<void> {
    if (this.#progress !== null) return;
    this.#progress = 0;
    this.#message = null;
    this.onChange();
    let shown = 0;
    try {
      await this.#store.install((fraction) => {
        this.#progress = fraction;
        if (fraction - shown >= 0.02) {
          shown = fraction;
          this.onChange();
        }
      });
    } catch (error) {
      this.#message = errorText(error);
    } finally {
      this.#progress = null;
      this.onChange();
    }
  }

  remove(): void {
    this.#local.stop();
    this.#store.remove();
    this.onChange();
  }

  async transcribe(samples: Float32Array, engine: Settings['speechEngine']): Promise<string> {
    if (engine === 'local') {
      if (!this.#store.isInstalled()) {
        throw new Error('Download speech recognition in Settings, under Voice, to talk to Link.');
      }
      return this.#local.transcribe(samples);
    }
    const key = await this.readKey();
    if (!key) throw new Error('Add your OpenAI key in Settings to use OpenAI transcription.');
    this.budget.check();
    const text = await transcribeWithOpenAi(this.baseUrl, key, samples);
    this.budget.addSeconds(samples.length / 16_000);
    return text;
  }

  dispose(): void {
    this.#local.stop();
  }
}
