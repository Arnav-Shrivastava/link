import { useEffect, useRef, useState } from 'react';
import { isRunning } from '../../../shared/task';
import { Button } from '../ui/button';
import { Icon } from '../ui/icons';
import { link } from '../ui/link';
import { Sources } from '../ui/sources';
import { attempt, useHome } from './store';

export function Chat() {
  const { view, task } = useHome();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const turns = view?.chat ?? [];
  const running = isRunning(task.status);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [turns.length, running]);

  return (
    <section aria-label="Chat" className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Chat</h1>
          <p className="mt-1.5 text-sm text-muted">
            Kept until you close Link. Approvals appear in the Link bar.
          </p>
        </div>
        {turns.length > 0 && (
          <Button onClick={() => void attempt(link.request('chat:clear'))}>New chat</Button>
        )}
      </div>
      <div className="mt-6 min-h-0 flex-1 space-y-6 overflow-y-auto pr-2" aria-live="polite">
        {turns.length === 0 && !running && (
          <p className="max-w-[52ch] text-sm leading-relaxed text-muted">
            Ask a question, or say what you want done. For example: “What is on my list today?”
          </p>
        )}
        {turns.map((turn) => (
          <article key={turn.id} className="space-y-3">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-raised px-4 py-2.5 text-sm break-words whitespace-pre-wrap">
              {turn.user}
            </p>
            <p className="max-w-[68ch] text-[15px] leading-relaxed break-words whitespace-pre-wrap select-text">
              {turn.reply}
            </p>
            <Sources sources={turn.sources} />
          </article>
        ))}
        {running && (
          <article className="space-y-3">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-raised px-4 py-2.5 text-sm break-words">
              {task.goal}
            </p>
            <p className="text-sm text-muted">
              {task.status === 'approval'
                ? 'Waiting for your approval in the Link bar.'
                : task.status === 'asking'
                  ? task.message
                  : (task.steps.at(-1)?.text ?? 'Thinking')}
            </p>
          </article>
        )}
        {task.status === 'error' && (
          <p role="alert" className="text-sm text-danger">
            {task.message}
          </p>
        )}
        <div ref={end} />
      </div>
      <form
        className="mt-4 flex items-center gap-2 rounded-2xl border border-line bg-raised p-1.5 focus-within:border-accent"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          void attempt(link.request('chat:send', text)).then((sent) => {
            if (sent) setText('');
          });
        }}
      >
        <input
          aria-label="Message"
          value={text}
          maxLength={2000}
          placeholder={task.status === 'asking' ? 'Type your answer' : 'Ask Link'}
          onChange={(event) => {
            setText(event.target.value);
          }}
          className="h-10 min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-muted"
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={!text.trim()}
          className="grid size-10 place-items-center rounded-xl bg-accent text-on-accent transition duration-150 hover:brightness-110 disabled:opacity-40"
        >
          <Icon name="send" />
        </button>
      </form>
    </section>
  );
}
