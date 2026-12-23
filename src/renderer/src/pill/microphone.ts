const SAMPLE_RATE = 16_000;
const MAX_SECONDS = 30;

/** Push-to-talk recorder. Samples stay in memory and the microphone closes on release. */
export class Microphone {
  #chunks: Float32Array[] = [];
  #stream: MediaStream | null = null;
  #context: AudioContext | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** Resolves when sound is really arriving, which can take a moment after opening the device. */
  async start(onLimit: () => void): Promise<void> {
    this.#chunks = [];
    this.#stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.#context = new AudioContext({ sampleRate: SAMPLE_RATE });
    await this.#context.audioWorklet.addModule('/pcm-worklet.js');
    const capture = new AudioWorkletNode(this.#context, 'pcm-capture');
    const live = new Promise<void>((resolve) => {
      capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
        this.#chunks.push(event.data);
        resolve();
      };
    });
    this.#context.createMediaStreamSource(this.#stream).connect(capture);
    this.#timer = setTimeout(onLimit, MAX_SECONDS * 1000);
    await live;
  }

  async stop(): Promise<Float32Array<ArrayBuffer>> {
    clearTimeout(this.#timer);
    this.#stream?.getTracks().forEach((track) => {
      track.stop();
    });
    await this.#context?.close();
    this.#stream = null;
    this.#context = null;

    const samples = new Float32Array(this.#chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    for (const chunk of this.#chunks) {
      samples.set(chunk, offset);
      offset += chunk.length;
    }
    this.#chunks = [];
    return samples;
  }
}
