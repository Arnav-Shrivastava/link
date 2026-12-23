import { useCallback, useEffect, useRef, useState } from 'react';
import type { Settings } from '../../../shared/settings';
import type { TaskView } from '../../../shared/task';
import { link } from '../ui/link';
import { pickVoice, shouldSpeak, speakable } from './spoken-text';

export function useSpeech(task: TaskView): { speaking: boolean; quiet: () => void } {
  const [speaking, setSpeaking] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const said = useRef<string | null>(null);

  const quiet = useCallback(() => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  useEffect(() => {
    void link.request('settings:get').then((view) => {
      setSettings(view.settings);
    });
    const stops = [
      link.on('settings', (view) => {
        setSettings(view.settings);
      }),
      link.on('quiet', quiet),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [quiet]);

  useEffect(() => {
    void link.request('speech:speaking', speaking);
  }, [speaking]);

  const { status, message } = task;
  useEffect(() => {
    if (!settings) return;
    if (!shouldSpeak(task, settings.spokenReplies)) {
      // A new task, or Stop, ends what was being said.
      said.current = null;
      quiet();
      return;
    }
    const key = `${status} ${message ?? ''}`;
    if (said.current === key) return;
    said.current = key;
    window.speechSynthesis.cancel();
    const voice = pickVoice(window.speechSynthesis.getVoices(), navigator.language);
    if (!voice) return;
    const words = new SpeechSynthesisUtterance(speakable(message ?? ''));
    words.voice = voice;
    words.lang = voice.lang;
    words.rate = settings.speechRate;
    const end = () => {
      if (said.current === key) setSpeaking(false);
    };
    words.onend = end;
    words.onerror = end;
    setSpeaking(true);
    window.speechSynthesis.speak(words);
    // Not the whole task: a change of cost or steps is not news.
  }, [status, message, settings, quiet]);

  return { speaking, quiet };
}
