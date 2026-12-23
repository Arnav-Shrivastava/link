import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import type { StepView } from '../../../shared/task';
import { Icon } from '../ui/icons';

const TONE = {
  running: 'text-accent',
  done: 'text-muted',
  skipped: 'text-muted line-through',
  failed: 'text-danger',
};
const NOTE = { running: '', done: '', skipped: 'Skipped', failed: 'Did not work' };

export function Timeline({ steps }: { steps: StepView[] }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [steps.length]);

  return (
    <ol ref={list} aria-label="Steps" className="max-h-56 overflow-y-auto pr-1">
      {steps.map((step, index) => (
        <motion.li
          key={step.id}
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          className="relative flex items-start gap-3 py-1.5"
        >
          {index < steps.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute top-8 bottom-[-6px] left-[13px] w-px bg-line"
            />
          )}
          <span
            className={`z-10 grid size-7 place-items-center rounded-full bg-raised ${TONE[step.state]}`}
          >
            <Icon name={step.icon} size={15} />
          </span>
          <span
            className={`min-w-0 flex-1 pt-1 text-sm break-words ${step.state === 'running' ? 'text-text' : TONE[step.state]}`}
          >
            {step.text}
          </span>
          {NOTE[step.state] && <span className="pt-1 text-xs text-muted">{NOTE[step.state]}</span>}
        </motion.li>
      ))}
    </ol>
  );
}
