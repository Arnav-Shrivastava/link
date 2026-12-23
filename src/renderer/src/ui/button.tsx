import type { ButtonHTMLAttributes } from 'react';

const TONES = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  plain: 'border border-line bg-raised text-text hover:border-muted',
  quiet: 'text-muted hover:bg-raised hover:text-text',
  danger: 'border border-line text-danger hover:border-danger',
};

export function Button({
  tone = 'plain',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONES }) {
  return (
    <button
      type="button"
      className={`no-drag inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition duration-150 disabled:opacity-50 ${TONES[tone]} ${className}`}
      {...rest}
    />
  );
}
