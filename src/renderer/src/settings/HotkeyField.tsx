import { useState } from 'react';
import { fieldStyle } from './fields';

const NAMED: Record<string, string> = {
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  '+': 'Plus',
};

function toAccelerator(event: React.KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null;
  // event.code keeps the base key when Shift or Option changes the character.
  const base = /^(?:Key|Digit)(.)$/.exec(event.code)?.[1] ?? NAMED[event.key] ?? event.key;
  const modifiers = [
    event.ctrlKey && 'Ctrl',
    event.metaKey && 'Super',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
  ].filter((part) => part !== false);
  return modifiers.length > 0 || /^F\d+$/.test(base) ? [...modifiers, base].join('+') : null;
}

export function HotkeyField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (accelerator: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  return (
    <button
      id={id}
      type="button"
      className={`${fieldStyle} text-left ${recording ? 'border-accent' : ''}`}
      onClick={() => {
        setRecording(true);
      }}
      onBlur={() => {
        setRecording(false);
      }}
      onKeyDown={(event) => {
        if (!recording || event.key === 'Tab') return;
        event.preventDefault();
        if (event.key === 'Escape') {
          setRecording(false);
          return;
        }
        const accelerator = toAccelerator(event);
        if (!accelerator) return;
        setRecording(false);
        onChange(accelerator);
      }}
    >
      {recording ? 'Press the new keys, or Esc to cancel' : value.replaceAll('+', ' + ')}
    </button>
  );
}
