import { motion } from 'framer-motion';
import { useState } from 'react';
import type { SettingsView } from '../../../shared/ipc';
import { Button } from '../ui/button';
import { Icon, type IconName } from '../ui/icons';
import { link } from '../ui/link';
import { Mark } from '../ui/mark';
import { KeyForm } from './KeyForm';
import { Permissions, usePermissions } from './Permissions';
import { SpeechModel } from './SpeechModel';

const PROMISES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'shield',
    title: 'You approve every action',
    text: 'You can relax this later in Settings.',
  },
  { icon: 'stop', title: 'Esc stops at once', text: 'Moving your mouse pauses a running task.' },
  {
    icon: 'keys',
    title: 'Passwords are off limits',
    text: 'Link never types into password fields.',
  },
];

export function Onboarding({ view }: { view: SettingsView }) {
  const [step, setStep] = useState(0);
  const permissions = usePermissions();
  const needsPermissions =
    !!permissions && Object.values(permissions).some((state) => state !== 'not_required');

  const steps = [
    {
      title: 'Say it, see it, approve it',
      body: (
        <>
          <p className="max-w-[52ch] leading-relaxed text-muted">
            Link carries out requests on your computer. It shows you each step before taking it.
          </p>
          <ul className="mt-8 space-y-5">
            {PROMISES.map((promise) => (
              <li key={promise.title} className="flex gap-4">
                <span className="mt-0.5 text-accent">
                  <Icon name={promise.icon} />
                </span>
                <div>
                  <p className="font-semibold">{promise.title}</p>
                  <p className="text-sm text-muted">{promise.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    ...(needsPermissions
      ? [
          {
            title: 'Give Link access',
            body: (
              <>
                <p className="mb-6 max-w-[52ch] text-muted">
                  Turn on each permission for Link. This page updates when access is granted.
                </p>
                <Permissions states={permissions} />
              </>
            ),
          },
        ]
      : []),
    {
      title: 'Connect your OpenAI account',
      body: (
        <>
          <p className="mb-6 max-w-[56ch] leading-relaxed text-muted">
            Bigger requests use OpenAI with your own key, and OpenAI bills you directly. For those
            requests, Link sends OpenAI a picture and the text of the window you are using.
          </p>
          <KeyForm hasKey={view.hasKey} />
        </>
      ),
    },
    {
      title: 'Talk to Link',
      body: (
        <>
          <p className="mb-6 max-w-[56ch] leading-relaxed text-muted">
            Optional. You can always type instead.
          </p>
          <SpeechModel speech={view.speech} />
          <p className="mt-8 text-sm">
            Open Link any time with{' '}
            <kbd className="rounded-md border border-line bg-raised px-2 py-1 font-sans font-semibold">
              {view.hotkey.replaceAll('+', ' + ')}
            </kbd>
          </p>
          {view.hotkeyProblem && (
            <p className="mt-3 text-sm text-danger">
              {view.hotkeyProblem} You can choose another in Settings.
            </p>
          )}
        </>
      ),
    },
  ];
  const current = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;

  return (
    <main className="mx-auto flex min-h-full max-w-2xl flex-col px-10 py-10">
      <Mark size={44} />
      <motion.div
        key={step}
        initial={{ opacity: 0, x: 12 }}
        animate={{ opacity: 1, x: 0 }}
        className="flex-1 pt-8"
      >
        <h1 className="mb-3 text-3xl font-semibold tracking-tight">{current?.title}</h1>
        {current?.body}
      </motion.div>
      <footer className="flex items-center gap-2 pt-8">
        <p className="mr-auto text-sm text-muted">
          {step + 1} of {steps.length}
        </p>
        {step > 0 && (
          <Button
            tone="quiet"
            onClick={() => {
              setStep(step - 1);
            }}
          >
            Back
          </Button>
        )}
        <Button
          tone="primary"
          onClick={() => {
            if (last) void link.request('settings:finish');
            else setStep(step + 1);
          }}
        >
          {last ? 'Start using Link' : 'Continue'}
        </Button>
      </footer>
    </main>
  );
}
