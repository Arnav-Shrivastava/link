import type { ApprovalMode } from '../../shared/settings';

/** `read` changes nothing, `write` changes the user's own data, `critical` always needs a click. */
export type Risk = 'read' | 'write' | 'critical';

/**
 * Who asked. `direct` is the user naming this exact action, `routine` is a step that the user
 * saved and started, and `background` is Link acting on its own.
 */
export type Origin = 'model' | 'direct' | 'routine' | 'background';

export interface GateInput {
  risk: Risk;
  /** Can carry text of someone's choosing to a place where other people could read it. */
  egress: boolean;
  /** Writes to Link's memory, which shapes later tasks. */
  memory: boolean;
  /** Why a click is needed, for a critical tool. */
  reason: string;
  origin: Origin;
  /** This task has read text written by other people. */
  tainted: boolean;
  mode: ApprovalMode;
  guide: boolean;
  paused: boolean;
}

export type GateVerdict =
  | { kind: 'allow' }
  | { kind: 'confirm'; critical: boolean; reason: string }
  | { kind: 'deny'; reason: string };

const deny = (reason: string): GateVerdict => ({ kind: 'deny', reason });

/** The one permission check for tools. The model's explanation is never an input. */
export function decide(input: GateInput): GateVerdict {
  const { risk, origin, tainted } = input;
  if (input.paused) return deny('Link is paused. Resume it from the tray.');
  if (origin === 'background' && (risk !== 'read' || input.egress)) {
    return deny('Background work may only read and notify.');
  }
  if ((input.guide || input.mode === 'guide_only') && risk !== 'read') {
    return deny('Link only points and explains in guide mode.');
  }
  if (input.memory && tainted) {
    return deny(
      'Link does not save memories in a task that has read content from other people. Add it on the Memory page.',
    );
  }
  if (risk === 'critical') {
    const warning = tainted
      ? ' This task has read content from other people, so check that you asked for this.'
      : '';
    return { kind: 'confirm', critical: true, reason: input.reason + warning };
  }
  if (tainted && (input.egress || risk === 'write')) {
    return {
      kind: 'confirm',
      critical: input.egress,
      reason: input.egress
        ? 'This task has read content from other people, and this step sends text out.'
        : 'This task has read content from other people, so Link asks before it changes anything.',
    };
  }
  if (risk === 'write' && input.mode === 'approve_all' && origin === 'model') {
    return { kind: 'confirm', critical: false, reason: 'You approve every action.' };
  }
  return { kind: 'allow' };
}
