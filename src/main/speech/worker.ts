// Runs in its own process, so a problem in the native recognizer cannot take Link down.
import { createRequire } from 'node:module';
import { join } from 'node:path';

interface Stream {
  acceptWaveform(wave: { sampleRate: number; samples: Float32Array }): void;
}
interface Recognizer {
  createStream(): Stream;
  decode(stream: Stream): void;
  getResult(stream: Stream): { text: string };
}
interface Sherpa {
  OfflineRecognizer: new (config: unknown) => Recognizer;
}

const { OfflineRecognizer } = createRequire(import.meta.url)('sherpa-onnx-node') as Sherpa;
const folder = process.argv[2] ?? '';

const recognizer = new OfflineRecognizer({
  featConfig: { sampleRate: 16_000, featureDim: 80 },
  modelConfig: {
    moonshine: {
      encoder: join(folder, 'encoder_model.ort'),
      mergedDecoder: join(folder, 'decoder_model_merged.ort'),
    },
    tokens: join(folder, 'tokens.txt'),
    numThreads: 2,
    provider: 'cpu',
    debug: 0,
  },
});

process.parentPort.on('message', (event) => {
  const { id, samples } = event.data as { id: number; samples: Float32Array };
  try {
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: 16_000, samples });
    recognizer.decode(stream);
    process.parentPort.postMessage({ id, text: recognizer.getResult(stream).text });
  } catch {
    process.parentPort.postMessage({ id, text: null });
  }
});
