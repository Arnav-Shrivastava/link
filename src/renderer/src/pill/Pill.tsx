import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isRunning, type TaskStatus } from '../../../shared/task';
import { Button } from '../ui/button';
import { Icon } from '../ui/icons';
import { link } from '../ui/link';
import { Sources } from '../ui/sources';
import { Approval } from './Approval';
import { usePill } from './store';
import { Timeline } from './Timeline';
import { usePushToTalk } from './use-push-to-talk';
import { useSpeech } from './use-speech';

const STATUS: Record<TaskStatus | 'listening', { label: string; tone: string; busy?: boolean }> = {
  idle: { label: 'Ready', tone: 'bg-muted' },
  listening: { label: 'Listening', tone: 'bg-accent', busy: true },
  transcribing: { label: 'Transcribing', tone: 'bg-accent', busy: true },
  thinking: { label: 'Thinking', tone: 'bg-accent', busy: true },
  acting: { label: 'Acting', tone: 'bg-accent', busy: true },
  approval: { label: 'Needs approval', tone: 'bg-warn' },
  asking: { label: 'Has a question', tone: 'bg-warn' },
  guiding: { label: 'Your turn', tone: 'bg-accent' },
  paused: { label: 'Paused', tone: 'bg-warn' },
  done: { label: 'Done', tone: 'bg-accent' },
  stopped: { label: 'Stopped', tone: 'bg-muted' },
  error: { label: 'Problem', tone: 'bg-danger' },
};

const iconButton =
  'no-drag grid size-10 shrink-0 place-items-center rounded-full transition duration-150';

export function Pill() {
  const { task, listening, transcribing, notice } = usePill();
  const [text, setText] = useState('');
  const [guide, setGuide] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const running = isRunning(task.status);

  const submit = useCallback(
    async (value: string, spoken: boolean) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      usePill.setState({ notice: null });
      const result = await link.request('task:submit', { text: trimmed, guide, spoken });
      if (result.ok) setText('');
      else usePill.setState({ notice: result.message });
    },
    [guide],
  );
  const { speaking, quiet } = useSpeech(task);
  const talk = usePushToTalk((words) => void submit(words, true));
  const press = useCallback(() => {
    // Talking over an answer stops it.
    quiet();
    talk.press();
  }, [quiet, talk]);

  useEffect(
    () =>
      link.on('shown', ({ listen }) => {
        input.current?.focus();
        if (listen) press();
      }),
    [press],
  );

  // The window is only as tall as its content, so it never covers more than it needs to.
  useEffect(() => {
    const element = shell.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      void link.request('pill:height', Math.ceil(element.getBoundingClientRect().height));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const status = STATUS[listening ? 'listening' : transcribing ? 'transcribing' : task.status];
  const message = notice ?? task.message;
  // The card or the question below already says what the current step is.
  const steps =
    task.approval || task.status === 'asking'
      ? task.steps.filter((step) => step.state !== 'running')
      : task.steps;
  const expanded = steps.length > 0 || !!task.approval || !!message;

  return (
    <div
      ref={shell}
      className="px-3 pt-2 pb-7"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        void link.request('task:escape');
      }}
    >
      <main className="panel-shadow overflow-hidden rounded-[26px] border border-line bg-surface transition-colors duration-150 has-[input:focus]:border-accent/60">
        <form
          className="drag flex h-[52px] items-center gap-2 pr-1.5 pl-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(text, false);
          }}
        >
          <button
            type="button"
            aria-label="Hold to talk"
            title="Hold to talk"
            aria-pressed={listening}
            onPointerDown={press}
            onKeyDown={(event) => {
              if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) press();
            }}
            className={`${iconButton} ${listening ? 'bg-accent text-on-accent' : 'text-accent hover:bg-raised'}`}
          >
            <Icon name="mic" />
          </button>
          <input
            ref={input}
            autoFocus
            onPointerDown={() => void link.request('pill:focus')}
            value={text}
            maxLength={2000}
            onChange={(event) => {
              quiet();
              setText(event.target.value);
            }}
            aria-label="Your request"
            placeholder={
              listening
                ? 'Listening. Let go when you finish.'
                : task.status === 'asking'
                  ? 'Type your answer, or hold the microphone'
                  : running
                    ? 'Change direction'
                    : guide
                      ? 'What should Link show you?'
                      : 'What should Link do?'
            }
            className="no-drag h-9 min-w-0 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted"
          />
          <span
            role="status"
            className="flex items-center gap-2 pr-1 text-xs font-medium text-muted"
          >
            <span
              className={`size-2 rounded-full ${status.tone} ${status.busy ? 'animate-pulse' : ''}`}
            />
            {status.label}
          </span>
          <button
            type="button"
            aria-pressed={guide}
            disabled={running}
            title="Show me how: Link points and explains, and you do the clicking"
            onClick={() => {
              setGuide(!guide);
            }}
            className={`no-drag flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition duration-150 disabled:opacity-50 ${guide ? 'border-accent text-accent' : 'border-line text-muted hover:text-text'}`}
          >
            <Icon name="guide" size={15} />
            Show me how
          </button>
          {speaking && !text && !running ? (
            <button
              type="button"
              aria-label="Stop reading aloud"
              title="Stop reading aloud (Esc)"
              onClick={quiet}
              className={`${iconButton} text-accent hover:bg-raised`}
            >
              <Icon name="stop" />
            </button>
          ) : running && !text ? (
            <button
              type="button"
              aria-label="Stop"
              title="Stop (Esc)"
              onClick={() => void link.request('task:stop')}
              className={`${iconButton} bg-danger text-surface hover:brightness-110`}
            >
              <Icon name="stop" />
            </button>
          ) : text ? (
            <button
              type="submit"
              aria-label="Send request"
              className={`${iconButton} bg-accent text-on-accent hover:brightness-110`}
            >
              <Icon name="send" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Settings"
              title="Settings"
              onClick={() => void link.request('pill:settings')}
              className={`${iconButton} text-muted hover:bg-raised hover:text-text`}
            >
              <Icon name="gear" />
            </button>
          )}
        </form>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="details"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="max-h-[560px] space-y-3 overflow-y-auto border-t border-line px-4 pt-3 pb-4"
            >
              {steps.length > 0 && <Timeline steps={steps} />}
              {task.approval && <Approval approval={task.approval} />}
              {message && !task.approval && (
                <p
                  aria-live="polite"
                  className={`max-h-72 overflow-y-auto leading-relaxed break-words whitespace-pre-wrap select-text ${task.status === 'asking' ? 'text-base font-semibold' : 'text-sm'} ${notice || task.status === 'error' ? 'text-danger' : 'text-text'}`}
                >
                  {message}
                </p>
              )}
              {!notice && <Sources sources={task.sources} />}
              {(task.status === 'paused' || task.status === 'guiding' || task.usage) && (
                <div className="flex items-center gap-2">
                  {task.usage && (
                    <p className="mr-auto text-xs text-muted tabular-nums">
                      {(task.usage.inputTokens + task.usage.outputTokens).toLocaleString()} tokens
                      {task.usage.estimatedUsd !== null &&
                        `, about $${task.usage.estimatedUsd.toFixed(4)}`}
                    </p>
                  )}
                  {task.status === 'paused' && (
                    <Button tone="primary" onClick={() => void link.request('task:resume')}>
                      <Icon name="play" size={16} />
                      Resume
                    </Button>
                  )}
                  {task.status === 'guiding' && (
                    <Button tone="primary" onClick={() => void link.request('task:next')}>
                      Next step
                    </Button>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
