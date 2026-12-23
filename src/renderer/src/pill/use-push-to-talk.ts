import { useCallback, useEffect, useMemo, useRef } from 'react';
import { link } from '../ui/link';
import { Microphone } from './microphone';
import { usePill } from './store';

/** Below this length a press was a tap, not speech. */
const MIN_SAMPLES = 16_000 * 0.3;

export function usePushToTalk(onText: (text: string) => void) {
  const session = useRef<{ microphone: Microphone; ready: Promise<void> } | null>(null);
  const handleText = useRef(onText);
  useEffect(() => {
    handleText.current = onText;
  }, [onText]);

  const release = useCallback(async () => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    usePill.setState({ listening: false });
    try {
      await current.ready;
      const samples = await current.microphone.stop();
      if (samples.length < MIN_SAMPLES) {
        usePill.setState({ notice: 'Hold the button while you speak, then let go.' });
        return;
      }
      usePill.setState({ transcribing: true });
      const result = await link.request('speech:transcribe', samples);
      if (!result.ok) usePill.setState({ notice: result.message });
      else if (result.text) handleText.current(result.text);
      else usePill.setState({ notice: 'I did not catch that. Try again.' });
    } catch {
      await current.microphone.stop().catch(() => undefined);
      usePill.setState({ notice: 'Link cannot use the microphone. Check your privacy settings.' });
    } finally {
      usePill.setState({ transcribing: false });
    }
  }, []);

  const press = useCallback(() => {
    if (session.current) return;
    const microphone = new Microphone();
    const ready = microphone.start(() => void release());
    const current = { microphone, ready };
    session.current = current;
    usePill.setState({ notice: null });
    // Say "Listening" only when it is true, so that the first word is not lost.
    ready.then(
      () => {
        if (session.current === current) usePill.setState({ listening: true });
      },
      // release() reports the problem, and a failed microphone needs no key release to end.
      () => void release(),
    );
  }, [release]);

  // Any release ends listening, including letting go of the global talk hotkey.
  useEffect(() => {
    const end = () => void release();
    window.addEventListener('keyup', end);
    window.addEventListener('pointerup', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('keyup', end);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('blur', end);
    };
  }, [release]);

  return useMemo(() => ({ press }), [press]);
}
