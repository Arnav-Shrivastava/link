import { useState } from 'react';
import type { Routine, RoutineStep } from '../../../shared/routines';
import { fieldStyle, Section } from '../settings/fields';
import { Button } from '../ui/button';
import { DeleteButton, Empty, IconButton, Rows } from '../ui/card';
import { link } from '../ui/link';
import { attempt, useHome } from './store';

type Kind = RoutineStep['kind'];
const KINDS: Record<Kind, string> = {
  open_app: 'Open an app',
  focus: 'Start a focus session',
  timer: 'Start a timer',
  music: 'Play a playlist',
  pause_music: 'Pause the music',
  task: 'Add a task',
  home: 'Control a device',
};
const NEW: Record<Kind, RoutineStep> = {
  open_app: { kind: 'open_app', name: '' },
  focus: { kind: 'focus', minutes: 25, breakMinutes: 5 },
  timer: { kind: 'timer', label: 'Timer', minutes: 10 },
  music: { kind: 'music', query: '' },
  pause_music: { kind: 'pause_music' },
  task: { kind: 'task', title: '' },
  home: { kind: 'home', entity: '', action: 'turn_on' },
};
const STUDY: Draft = {
  id: null,
  name: 'Study mode',
  steps: [
    { kind: 'open_app', name: 'Notepad' },
    { kind: 'focus', minutes: 25, breakMinutes: 5 },
  ],
};

function describe(step: RoutineStep): string {
  switch (step.kind) {
    case 'open_app':
      return `Open ${step.name}`;
    case 'focus':
      return `Focus for ${step.minutes} minutes`;
    case 'timer':
      return `${step.label} for ${step.minutes} minutes`;
    case 'music':
      return step.query ? `Play "${step.query}"` : 'Resume the music';
    case 'pause_music':
      return 'Pause the music';
    case 'task':
      return `Add "${step.title}"`;
    case 'home':
      return `${step.action.replaceAll('_', ' ')} ${step.entity}`;
  }
}

const sentence = (steps: RoutineStep[]) =>
  steps
    .map(describe)
    .map((text, index) => (index ? text.charAt(0).toLowerCase() + text.slice(1) : text))
    .join(', then ');

interface Draft {
  id: string | null;
  name: string;
  steps: RoutineStep[];
}

export function Routines() {
  const routines = useHome((state) => state.view?.routines);
  const [draft, setDraft] = useState<Draft | null>(null);
  if (!routines) return null;
  if (draft) {
    return (
      <Editor
        start={draft}
        onClose={() => {
          setDraft(null);
        }}
      />
    );
  }
  const create = (from: Draft) => () => {
    setDraft(from);
  };
  return (
    <Section
      title="Routines"
      intro="Several steps under one name. Say “start” and the name to run one. Each step passes the same safety checks as any other action."
    >
      <div className="flex gap-2">
        <Button tone="primary" onClick={create({ id: null, name: '', steps: [NEW.open_app] })}>
          New routine
        </Button>
        {routines.length === 0 && (
          <Button onClick={create(STUDY)}>Start from a study example</Button>
        )}
      </div>
      {routines.length === 0 ? (
        <Empty>No routines yet.</Empty>
      ) : (
        <Rows>
          {routines.map((routine: Routine) => (
            <li key={routine.id} className="flex items-center gap-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold break-words">{routine.name}</p>
                <p className="mt-0.5 text-sm text-muted">{sentence(routine.steps)}</p>
              </div>
              <Button
                tone="primary"
                onClick={() => void attempt(link.request('routine:run', routine.id))}
              >
                Start
              </Button>
              <Button onClick={create(routine)}>Edit</Button>
              <DeleteButton
                label={`Delete ${routine.name}`}
                onDelete={() => void attempt(link.request('routine:delete', routine.id))}
              />
            </li>
          ))}
        </Rows>
      )}
    </Section>
  );
}

function Editor({ start, onClose }: { start: Draft; onClose: () => void }) {
  const [name, setName] = useState(start.name);
  const [steps, setSteps] = useState(start.steps);
  const change = (index: number, step: RoutineStep) => {
    setSteps(steps.map((item, at) => (at === index ? step : item)));
  };
  const move = (index: number) => {
    const next = [...steps];
    const [step] = next.splice(index, 1);
    if (step) next.splice(index - 1, 0, step);
    setSteps(next);
  };
  return (
    <Section title={start.id ? 'Edit routine' : 'New routine'}>
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          void attempt(link.request('routine:save', { id: start.id, name, steps })).then(
            (saved) => {
              if (saved) onClose();
            },
          );
        }}
      >
        <label className="block max-w-md text-sm font-semibold">
          Name
          <input
            required
            autoFocus
            maxLength={60}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            className={`${fieldStyle} mt-2`}
          />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Steps</legend>
          <ol className="divide-y divide-line rounded-xl border border-line bg-raised">
            {steps.map((step, index) => (
              <li key={index} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                <span className="w-5 text-center text-sm text-muted tabular-nums">{index + 1}</span>
                <select
                  aria-label={`Step ${index + 1}`}
                  value={step.kind}
                  onChange={(event) => {
                    change(index, NEW[event.target.value as Kind]);
                  }}
                  className={`${fieldStyle} w-52!`}
                >
                  {Object.entries(KINDS).map(([kind, label]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                </select>
                <StepFields
                  step={step}
                  onChange={(next) => {
                    change(index, next);
                  }}
                />
                <span className="ml-auto flex">
                  {index > 0 && (
                    <Button
                      tone="quiet"
                      onClick={() => {
                        move(index);
                      }}
                    >
                      Up
                    </Button>
                  )}
                  {steps.length > 1 && (
                    <IconButton
                      icon="close"
                      label={`Remove step ${index + 1}`}
                      onClick={() => {
                        setSteps(steps.filter((_, at) => at !== index));
                      }}
                    />
                  )}
                </span>
              </li>
            ))}
          </ol>
          <Button
            className="mt-3"
            disabled={steps.length >= 20}
            onClick={() => {
              setSteps([...steps, NEW.open_app]);
            }}
          >
            Add a step
          </Button>
        </fieldset>
        <div className="flex gap-2">
          <Button type="submit" tone="primary">
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Section>
  );
}

function StepFields({
  step,
  onChange,
}: {
  step: RoutineStep;
  onChange: (step: RoutineStep) => void;
}) {
  const text = (
    label: string,
    value: string,
    set: (value: string) => RoutineStep,
    optional = false,
  ) => (
    <input
      aria-label={label}
      placeholder={label}
      required={!optional}
      maxLength={200}
      value={value}
      onChange={(event) => {
        onChange(set(event.target.value));
      }}
      className={`${fieldStyle} min-w-32 flex-1`}
    />
  );
  const number = (label: string, value: number, set: (value: number) => RoutineStep) => (
    <label className="flex items-center gap-2 text-sm text-muted">
      <input
        type="number"
        aria-label={label}
        required
        min={label === 'Break minutes' ? 0 : 1}
        max={label === 'Break minutes' ? 60 : 480}
        value={value}
        onChange={(event) => {
          onChange(set(Number(event.target.value)));
        }}
        className={`${fieldStyle} w-20!`}
      />
      {label === 'Break minutes' ? 'min break' : 'min'}
    </label>
  );
  switch (step.kind) {
    case 'open_app':
      return text('App name', step.name, (name) => ({ ...step, name }));
    case 'focus':
      return (
        <>
          {number('Minutes', step.minutes, (minutes) => ({ ...step, minutes }))}
          {number('Break minutes', step.breakMinutes, (breakMinutes) => ({
            ...step,
            breakMinutes,
          }))}
        </>
      );
    case 'timer':
      return (
        <>
          {text('Label', step.label, (label) => ({ ...step, label }))}
          {number('Minutes', step.minutes, (minutes) => ({ ...step, minutes }))}
        </>
      );
    case 'music':
      return text(
        'Playlist, or empty to resume',
        step.query,
        (query) => ({ ...step, query }),
        true,
      );
    case 'pause_music':
      return null;
    case 'task':
      return text('Task', step.title, (title) => ({ ...step, title }));
    case 'home':
      return (
        <>
          {text('Device, such as light.desk', step.entity, (entity) => ({ ...step, entity }))}
          {text('Action, such as turn_on', step.action, (action) => ({ ...step, action }))}
        </>
      );
  }
}
