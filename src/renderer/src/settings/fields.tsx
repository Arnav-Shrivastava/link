import { useEffect, useId, useState, type ReactNode } from 'react';

export const fieldStyle =
  'h-10 w-full rounded-lg border border-line bg-sunken px-3 text-sm text-text outline-none transition duration-150 placeholder:text-muted focus:border-accent';

export function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {intro && <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-muted">{intro}</p>}
      <div className="mt-6 space-y-6">{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {hint && <p className="mt-0.5 max-w-[60ch] text-sm text-muted">{hint}</p>}
      <div className="mt-2 max-w-md">{children(id)}</div>
    </div>
  );
}

/** Saves when the user leaves the field or presses Enter, not on every key. */
export function CommitInput({
  id,
  value,
  onCommit,
  type = 'text',
  ...rest
}: {
  id: string;
  value: string;
  onCommit: (value: string) => void;
  type?: 'text' | 'number';
  min?: number;
  max?: number;
  step?: number;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <input
      id={id}
      type={type}
      value={draft}
      className={fieldStyle}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
      {...rest}
    />
  );
}

export function Choices<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="max-w-xl divide-y divide-line overflow-hidden rounded-xl border border-line bg-raised">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 px-4 py-3 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => {
                onChange(option.value);
              }}
              className="mt-0.5 size-4 accent-accent outline-none"
            />
            <span>
              <span className="block text-sm font-medium">{option.label}</span>
              {option.hint && <span className="block text-sm text-muted">{option.hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex max-w-xl cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="mt-0.5 size-4 accent-accent"
      />
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

/** A daily time that can be switched off. */
export function ClockField({
  label,
  hint,
  value,
  usual,
  onChange,
}: {
  label: string;
  hint: string;
  value: string | null;
  usual: string;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="flex items-start gap-4">
      <Toggle
        label={label}
        hint={hint}
        checked={value !== null}
        onChange={(on) => {
          onChange(on ? usual : null);
        }}
      />
      {value !== null && (
        <input
          type="time"
          aria-label={`${label} time`}
          value={value}
          onChange={(event) => {
            if (event.target.value) onChange(event.target.value);
          }}
          className={`${fieldStyle} w-28!`}
        />
      )}
    </div>
  );
}
