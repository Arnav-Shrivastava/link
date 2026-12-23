import { useEffect, useState, type ReactNode } from 'react';
import { Button } from './button';
import { Icon, type IconName } from './icons';

export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-raised">
      {children}
    </ul>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed border-line px-4 py-5 text-sm text-muted">
    {children}
  </p>
);

export function IconButton({
  icon,
  label,
  onClick,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition duration-150 hover:bg-sunken hover:text-text"
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

/** Deletes only on a second click. */
export function DeleteButton({
  label,
  text,
  onDelete,
}: {
  label: string;
  /** Shows a button with these words in place of the icon. */
  text?: string;
  onDelete: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => {
      setArmed(false);
    }, 4000);
    return () => {
      clearTimeout(timer);
    };
  }, [armed]);
  if (!armed && text) {
    return (
      <Button
        tone="danger"
        aria-label={label}
        onClick={() => {
          setArmed(true);
        }}
      >
        {text}
      </Button>
    );
  }
  if (!armed) {
    return (
      <IconButton
        icon="close"
        label={label}
        onClick={() => {
          setArmed(true);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setArmed(false);
        onDelete();
      }}
      className="h-8 shrink-0 rounded-lg border border-danger px-2.5 text-xs font-semibold text-danger"
    >
      Delete?
    </button>
  );
}
