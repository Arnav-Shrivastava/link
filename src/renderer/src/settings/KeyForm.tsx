import { useRef, useState } from 'react';
import { Button } from '../ui/button';
import { link } from '../ui/link';
import { fieldStyle } from './fields';

/** The key goes straight from the input to the main process. It is never put in React state. */
export function KeyForm({ hasKey }: { hasKey: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const saveKey = async () => {
    if (!input.current) return;
    if (input.current.value.trim().length < 8) {
      setMessage({ ok: false, text: 'Paste your whole key first.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await link.request('key:save', input.current.value);
      if (result.ok) input.current.value = '';
      setMessage(
        result.ok
          ? { ok: true, text: 'Key checked and saved.' }
          : { ok: false, text: result.message },
      );
    } catch {
      setMessage({ ok: false, text: 'The key could not be saved.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void saveKey();
      }}
    >
      <label htmlFor="openai-key" className="text-sm font-semibold">
        {hasKey ? 'Replace your OpenAI key' : 'Your OpenAI key'}
      </label>
      <p id="openai-key-hint" className="mt-0.5 max-w-[60ch] text-sm text-muted">
        Encrypted by your operating system and sent only to OpenAI. Checking it is free.
      </p>
      <div className="mt-2 flex max-w-xl gap-2">
        <input
          ref={input}
          id="openai-key"
          type="password"
          autoComplete="off"
          aria-describedby="openai-key-hint"
          placeholder={hasKey ? 'A key is saved' : 'sk-...'}
          className={fieldStyle}
        />
        <Button type="submit" tone="primary" className="h-10" disabled={busy}>
          {busy ? 'Checking' : 'Check and save'}
        </Button>
        {hasKey && (
          <Button
            tone="danger"
            className="h-10"
            disabled={busy}
            onClick={() => {
              void link.request('key:delete');
              setMessage({ ok: true, text: 'Key deleted from this computer.' });
            }}
          >
            Delete
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-accent' : 'text-danger'}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
