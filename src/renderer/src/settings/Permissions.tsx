import { useEffect, useState } from 'react';
import type { PermissionName, PermissionState } from '../../../shared/ipc';
import { Button } from '../ui/button';
import { link } from '../ui/link';

const DETAILS: Record<PermissionName, { label: string; why: string }> = {
  accessibility: {
    label: 'Accessibility',
    why: 'Lets Link read buttons and fields, then click and type.',
  },
  screen_recording: {
    label: 'Screen Recording',
    why: 'Lets Link see the window you are working in.',
  },
  microphone: { label: 'Microphone', why: 'Lets you talk to Link while you hold the button.' },
};

export function usePermissions() {
  const [states, setStates] = useState<Record<PermissionName, PermissionState> | null>(null);
  // The system does not announce changes, so check while this screen is open.
  useEffect(() => {
    const check = () => void link.request('permissions:get').then(setStates);
    check();
    const timer = setInterval(check, 1500);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return states;
}

export function Permissions({ states }: { states: Record<PermissionName, PermissionState> }) {
  const needed = (Object.keys(DETAILS) as PermissionName[]).filter(
    (name) => states[name] !== 'not_required',
  );
  return (
    <ul className="max-w-xl divide-y divide-line rounded-xl border border-line bg-raised">
      {needed.map((name) => (
        <li key={name} className="flex items-center gap-4 px-4 py-3">
          <div className="flex-1">
            <p className="text-sm font-semibold">{DETAILS[name].label}</p>
            <p className="text-sm text-muted">{DETAILS[name].why}</p>
          </div>
          {states[name] === 'granted' ? (
            <span className="text-sm font-semibold text-accent">Granted</span>
          ) : (
            <Button onClick={() => void link.request('permissions:open', name)}>
              Open settings
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
