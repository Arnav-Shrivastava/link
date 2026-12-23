import { useEffect, useMemo, useState } from 'react';
import {
  STUDY_RATINGS,
  type DeckView,
  type StudyCard,
  type StudyRating,
} from '../../../shared/assistant';
import { fieldStyle, Section } from '../settings/fields';
import { Button } from '../ui/button';
import { DeleteButton, Empty, Rows } from '../ui/card';
import { link } from '../ui/link';
import { attempt, useHome } from './store';

type Mode = { kind: 'review' | 'quiz'; deck: DeckView; cards: StudyCard[] } | null;

export function Study() {
  const study = useHome((state) => state.view?.study);
  const [mode, setMode] = useState<Mode>(null);
  const [planning, setPlanning] = useState<string | null>(null);
  if (!study) return null;
  const close = () => {
    setMode(null);
  };
  if (mode?.kind === 'review') return <Review {...mode} onClose={close} />;
  if (mode?.kind === 'quiz') return <Quiz {...mode} onClose={close} />;

  const open = (kind: 'review' | 'quiz', deck: DeckView) => async () => {
    const cards = await link.request('study:cards', deck.id);
    const chosen =
      kind === 'review' ? cards.filter((card) => card.due) : shuffle(cards).slice(0, 10);
    setMode({ kind, deck, cards: chosen });
  };

  return (
    <Section
      title="Study"
      intro="Choose one of your PDFs. Link makes flashcards and quiz questions, each with the page it comes from. The text of the PDF is sent to OpenAI."
    >
      <div className="flex items-center gap-4">
        <Button
          tone="primary"
          disabled={study.progress !== null}
          onClick={() => void attempt(link.request('study:import'))}
        >
          Add a PDF
        </Button>
        {study.progress && (
          <>
            <p role="status" className="text-sm text-muted">
              {study.progress}
            </p>
            <Button tone="quiet" onClick={() => void link.request('study:cancel')}>
              Stop
            </Button>
          </>
        )}
      </div>
      {study.decks.length === 0 && !study.progress && (
        <Empty>No decks yet. Lecture notes and textbook chapters work well. Scans do not.</Empty>
      )}
      {study.decks.length > 0 && (
        <Rows>
          {study.decks.map((deck) => (
            <li key={deck.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-40 flex-1">
                  <p className="text-sm font-semibold break-words">{deck.name}</p>
                  <p className="text-xs text-muted">
                    {plural(deck.cards, 'card')}, {plural(deck.pages, 'page')}
                    {deck.examDate && `, exam on ${deck.examDate}`}
                  </p>
                </div>
                <Button
                  tone={deck.due ? 'primary' : 'plain'}
                  disabled={!deck.due}
                  onClick={() => void open('review', deck)()}
                >
                  {deck.due ? `Review ${deck.due}` : 'Nothing due'}
                </Button>
                <Button onClick={() => void open('quiz', deck)()}>Quiz</Button>
                <Button
                  onClick={() => {
                    setPlanning(planning === deck.id ? null : deck.id);
                  }}
                >
                  Plan
                </Button>
                <DeleteButton
                  label={`Delete ${deck.name}`}
                  onDelete={() => void attempt(link.request('study:delete', deck.id))}
                />
              </div>
              {planning === deck.id && (
                <PlanForm
                  deck={deck}
                  onDone={() => {
                    setPlanning(null);
                  }}
                />
              )}
            </li>
          ))}
        </Rows>
      )}
    </Section>
  );
}

function PlanForm({ deck, onDone }: { deck: DeckView; onDone: () => void }) {
  const [examDate, setExamDate] = useState(deck.examDate ?? '');
  const [sessions, setSessions] = useState(5);
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        void attempt(link.request('study:plan', { deckId: deck.id, examDate, sessions })).then(
          (saved) => {
            if (saved) onDone();
          },
        );
      }}
    >
      <label className="text-xs font-semibold">
        Exam date
        <input
          type="date"
          required
          value={examDate}
          onChange={(event) => {
            setExamDate(event.target.value);
          }}
          className={`${fieldStyle} mt-1 block w-40!`}
        />
      </label>
      <label className="text-xs font-semibold">
        Sessions
        <input
          type="number"
          min={1}
          max={30}
          required
          value={sessions}
          onChange={(event) => {
            setSessions(Number(event.target.value));
          }}
          className={`${fieldStyle} mt-1 block w-24!`}
        />
      </label>
      <Button type="submit" className="h-10">
        Add to my tasks
      </Button>
    </form>
  );
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const LABELS: Record<StudyRating, string> = {
  again: 'Again',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
};

function Frame({
  deck,
  step,
  total,
  onClose,
  children,
}: {
  deck: DeckView;
  step: number;
  total: number;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={deck.name} className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{deck.name}</h1>
          <p className="text-sm text-muted tabular-nums">
            {Math.min(step + 1, total)} of {total}
          </p>
        </div>
        <Button onClick={onClose}>Close</Button>
      </div>
      {children}
    </section>
  );
}

const Reference = ({ card }: { card: StudyCard }) => (
  <p className="mt-4 border-t border-line pt-3 text-sm text-muted">
    <span className="font-semibold text-text">Page {card.page}</span> “{card.quote}”
  </p>
);

function Review({
  deck,
  cards,
  onClose,
}: {
  deck: DeckView;
  cards: StudyCard[];
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const card = cards[index];

  if (!card) {
    return (
      <Frame deck={deck} step={cards.length} total={cards.length} onClose={onClose}>
        <Empty>
          That is all for now. Link brings each card back when you are about to forget it.
        </Empty>
      </Frame>
    );
  }
  return (
    <Frame deck={deck} step={index} total={cards.length} onClose={onClose}>
      <div className="rounded-2xl border border-line bg-raised p-6">
        <p className="text-lg leading-relaxed">{card.front}</p>
        {shown && (
          <>
            <p className="mt-4 text-base leading-relaxed text-accent">{card.back}</p>
            <Reference card={card} />
          </>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        {shown ? (
          STUDY_RATINGS.map((rating) => (
            <Button
              key={rating}
              className="flex-1"
              onClick={() => {
                void attempt(link.request('study:review', { cardId: card.id, rating })).then(
                  (saved) => {
                    if (!saved) return;
                    setShown(false);
                    setIndex(index + 1);
                  },
                );
              }}
            >
              {LABELS[rating]}
            </Button>
          ))
        ) : (
          <Button
            tone="primary"
            className="flex-1"
            onClick={() => {
              setShown(true);
            }}
          >
            Show answer
          </Button>
        )}
      </div>
    </Frame>
  );
}

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

function Quiz({
  deck,
  cards,
  onClose,
}: {
  deck: DeckView;
  cards: StudyCard[];
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const card = cards[index];
  const options = useMemo(() => (card ? shuffle([card.back, ...card.wrong]) : []), [card]);
  useEffect(() => {
    setPicked(null);
  }, [index]);

  if (!card) {
    return (
      <Frame deck={deck} step={cards.length} total={cards.length} onClose={onClose}>
        <p className="text-lg">
          You got {right} of {cards.length} right.
        </p>
      </Frame>
    );
  }
  return (
    <Frame deck={deck} step={index} total={cards.length} onClose={onClose}>
      <p className="text-lg leading-relaxed">{card.front}</p>
      <div className="mt-5 space-y-2">
        {options.map((option) => {
          const tone =
            picked === null
              ? 'border-line hover:border-accent'
              : option === card.back
                ? 'border-accent text-accent'
                : option === picked
                  ? 'border-danger text-danger'
                  : 'border-line text-muted';
          return (
            <button
              key={option}
              type="button"
              disabled={picked !== null}
              onClick={() => {
                setPicked(option);
                if (option === card.back) setRight(right + 1);
              }}
              className={`block w-full rounded-xl border bg-raised px-4 py-3 text-left text-sm leading-relaxed transition duration-150 ${tone}`}
            >
              {option}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <>
          <p role="status" className="mt-4 text-sm font-semibold">
            {picked === card.back ? 'Right.' : 'Not quite.'}
          </p>
          <Reference card={card} />
          <Button
            tone="primary"
            className="mt-4"
            onClick={() => {
              setIndex(index + 1);
            }}
          >
            Next
          </Button>
        </>
      )}
    </Frame>
  );
}
