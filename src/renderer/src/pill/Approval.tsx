import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import type { ApprovalView } from '../../../shared/task';
import { Button } from '../ui/button';
import { Icon } from '../ui/icons';
import { link } from '../ui/link';

export function Approval({ approval }: { approval: ApprovalView }) {
  const card = useRef<HTMLElement>(null);
  // Focus the card, not a button, so a stray Enter cannot approve anything.
  useEffect(() => {
    card.current?.focus();
  }, [approval.id]);
  const decide = (decision: 'approve' | 'skip') => () => {
    void link.request('task:decide', { id: approval.id, decision });
  };

  return (
    <motion.section
      ref={card}
      tabIndex={-1}
      role="alertdialog"
      aria-labelledby="approval-title"
      aria-describedby="approval-reason"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border bg-raised p-4 outline-none ${approval.critical ? 'border-warn' : 'border-accent'}`}
    >
      <div className="flex items-start gap-3">
        <span className={approval.critical ? 'text-warn' : 'text-accent'}>
          <Icon name="shield" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="approval-title" className="text-base leading-snug font-semibold break-words">
            {approval.title}
          </h2>
          {approval.detail && (
            <pre className="mt-2 max-h-36 overflow-auto rounded-lg bg-sunken p-3 font-sans text-sm break-words whitespace-pre-wrap select-text">
              {approval.detail}
            </pre>
          )}
          <p id="approval-reason" className="mt-1.5 text-sm text-muted">
            {approval.app && <span className="text-text">{approval.app}. </span>}
            {approval.reason}
          </p>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button tone="danger" className="mr-auto" onClick={() => void link.request('task:stop')}>
          Stop
        </Button>
        <Button onClick={decide('skip')}>Skip</Button>
        <Button tone="primary" onClick={decide('approve')}>
          Approve
        </Button>
      </div>
    </motion.section>
  );
}
