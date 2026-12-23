import type { ReactNode } from 'react';
import type { StepIcon } from '../../../shared/task';

const PATHS = {
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </>
  ),
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />,
  play: <path d="M8 5.5v13l10-6.5z" fill="currentColor" />,
  gear: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  guide: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  click: <path d="m6 4 12.5 7-5.6 1.7L10 18z" />,
  type: <path d="M5 6V5h14v1M12 5v14M9.5 19h5" />,
  keys: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" />
    </>
  ),
  scroll: <path d="m8 8 4-4 4 4M8 16l4 4 4-4M12 5v14" />,
  drag: <path d="M4 12h15M14 7l5 5-5 5M4 8v8" />,
  app: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <path d="M3.5 9.5h17" />
    </>
  ),
  wait: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  point: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </>
  ),
  ask: <path d="M9 9.5a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8v.5M12 18h.01" />,
  you: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 19.5c1-3.5 3.6-5 7-5s6 1.5 7 5" />
    </>
  ),
  done: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  tool: (
    <path d="M14.5 6.5a4 4 0 0 0-5.3 5l-5 5 3.3 3.3 5-5a4 4 0 0 0 5-5.3l-2.5 2.5-2.8-.7-.7-2.8z" />
  ),
  shield: <path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6z" />,
} satisfies Record<string, ReactNode> & Record<StepIcon, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {PATHS[name]}
    </svg>
  );
}
