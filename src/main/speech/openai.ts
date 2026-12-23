import { z } from 'zod';

const SAMPLE_RATE = 16_000;
export const TRANSCRIBE_MODEL = 'gpt-transcribe';
const replySchema = z.object({ text: z.string() });

/** Wraps samples in a 16-bit mono WAV file, in memory. */
export function toWav(samples: Float32Array): Buffer<ArrayBuffer> {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((sample, index) => {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32_767), 44 + index * 2);
  });
  return wav;
}

export async function transcribeWithOpenAi(
  baseUrl: string,
  key: string,
  samples: Float32Array,
  request: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData();
  form.set('model', TRANSCRIBE_MODEL);
  form.set('file', new Blob([toWav(samples)], { type: 'audio/wav' }), 'speech.wav');
  let response: Response;
  try {
    response = await request(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error('Could not reach OpenAI to transcribe your voice.');
  }
  if (response.status === 401) throw new Error('OpenAI did not accept your key.');
  if (!response.ok) throw new Error(`OpenAI could not transcribe that (error ${response.status}).`);
  const parsed = replySchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error('OpenAI sent an unexpected reply.');
  return parsed.data.text.trim();
}
