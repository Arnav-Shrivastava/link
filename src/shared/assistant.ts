import type { Source } from './task';

/** The pages of the main window. */
export const PAGES = ['Home', 'Chat', 'Memory', 'Activity', 'Settings'] as const;
export type Page = (typeof PAGES)[number];

export interface ActivityEntry {
  id: string;
  at: string;
  kind: 'task' | 'tool' | 'background';
  title: string;
  outcome: string;
  details: string[];
}

export interface ChatTurn {
  id: string;
  user: string;
  reply: string;
  sources: Source[];
}

export const MEMORY_KINDS = ['preference', 'person', 'project', 'routine'] as const;
export interface Memory {
  id: string;
  kind: (typeof MEMORY_KINDS)[number];
  text: string;
  savedAt: string;
}

export interface TodoItem {
  id: string;
  title: string;
  /** A local date, or null. */
  due: string | null;
  doneAt: string | null;
  createdAt: string;
}

export interface Note {
  id: string;
  text: string;
  savedAt: string;
}

export const REPEATS = ['none', 'daily', 'weekdays', 'weekly'] as const;
export interface Reminder {
  id: string;
  text: string;
  at: string;
  repeat: (typeof REPEATS)[number];
  /** Set once a reminder that does not repeat has been shown. */
  firedAt: string | null;
}

export interface Timer {
  id: string;
  label: string;
  kind: 'timer' | 'focus' | 'break';
  minutes: number;
  /** For a focus session: the break that follows. */
  breakMinutes: number;
  endsAt: string;
}

export interface Brief {
  id: 'morning' | 'evening';
  at: string;
  sections: { title: string; lines: string[] }[];
}

export interface PlanView {
  tasks: TodoItem[];
  notes: Note[];
  reminders: Reminder[];
  timers: Timer[];
  briefs: Brief[];
  focusMinutesToday: number;
}

/** Everything the main window shows, apart from settings. Sent whole on each change. */
export interface AssistantView {
  /** Set when saved data cannot be opened. */
  problem: string | null;
  chat: ChatTurn[];
  memories: Memory[];
  plan: PlanView;
  spend: { todayUsd: number; monthUsd: number };
}
