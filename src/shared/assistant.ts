import type { Source } from './task';

/** The pages of the main window. */
export const PAGES = ['Home', 'Chat', 'Activity', 'Settings'] as const;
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

/** Everything the main window shows, apart from settings. Sent whole on each change. */
export interface AssistantView {
  /** Set when saved data cannot be opened. */
  problem: string | null;
  chat: ChatTurn[];
  spend: { todayUsd: number; monthUsd: number };
}
