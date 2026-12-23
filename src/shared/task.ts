import type { Point, Rect } from './geometry';

export type TaskStatus =
  | 'idle'
  | 'transcribing'
  | 'thinking'
  | 'acting'
  | 'approval'
  | 'asking'
  | 'guiding'
  | 'paused'
  | 'done'
  | 'stopped'
  | 'error';

export type StepIcon =
  | 'click'
  | 'type'
  | 'keys'
  | 'scroll'
  | 'drag'
  | 'app'
  | 'wait'
  | 'point'
  | 'ask'
  | 'you'
  | 'done'
  | 'tool';

export interface StepView {
  id: number;
  icon: StepIcon;
  text: string;
  state: 'running' | 'done' | 'skipped' | 'failed';
}

export interface ApprovalView {
  id: number;
  title: string;
  /** Exact text or keys, when there is something to show in full. */
  detail: string | null;
  app: string | null;
  reason: string;
  /** Always-confirm actions such as send, delete or pay. */
  critical: boolean;
}

export interface UsageView {
  inputTokens: number;
  outputTokens: number;
  /** Null when the model has no entry in the price file. */
  estimatedUsd: number | null;
}

/** A web page that an answer is based on. */
export interface Source {
  title: string;
  url: string;
}

export interface TaskView {
  status: TaskStatus;
  goal: string | null;
  message: string | null;
  steps: StepView[];
  approval: ApprovalView | null;
  guide: boolean;
  usage: UsageView | null;
  sources: Source[];
  /** The request was spoken, so the answer may be too. */
  spoken: boolean;
}

export const IDLE_TASK: TaskView = {
  status: 'idle',
  goal: null,
  message: null,
  steps: [],
  approval: null,
  guide: false,
  usage: null,
  sources: [],
  spoken: false,
};

/** States in which a task is under way and Stop has something to stop. */
export function isRunning(status: TaskStatus): boolean {
  return ['thinking', 'acting', 'approval', 'asking', 'guiding', 'paused'].includes(status);
}

export interface OverlayMark {
  /** `none` shows only the label, next to the pointer. */
  shape: 'none' | 'box' | 'circle' | 'arrow';
  /** In overlay window coordinates. */
  rect: Rect;
  label: string | null;
  tone: 'accent' | 'warning';
}

export interface OverlayView {
  marks: OverlayMark[];
  /** Link's own pointer. The user's mouse is separate. */
  pointer: Point | null;
}
