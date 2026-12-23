import { z } from 'zod';
import type { ActivityEntry, AssistantView, Page } from './assistant';
import { settingsPatchSchema, type Settings } from './settings';
import type { OverlayView, TaskView } from './task';

export type WindowRole = 'pill' | 'settings' | 'overlay';

export const permissionNameSchema = z.enum(['accessibility', 'screen_recording', 'microphone']);
export type PermissionName = z.infer<typeof permissionNameSchema>;
export type PermissionState = 'granted' | 'missing' | 'not_required';

const nothing = z.undefined();

/** Every request a window can make, which windows may make it, and the exact input allowed. */
export const REQUESTS = {
  'task:submit': {
    roles: ['pill'],
    input: z.strictObject({
      text: z.string().trim().min(1).max(2000),
      guide: z.boolean(),
      spoken: z.boolean(),
    }),
  },
  'task:decide': {
    roles: ['pill'],
    input: z.strictObject({ id: z.int(), decision: z.enum(['approve', 'skip']) }),
  },
  'task:stop': { roles: ['pill'], input: nothing },
  'task:escape': { roles: ['pill'], input: nothing },
  'task:resume': { roles: ['pill'], input: nothing },
  'task:next': { roles: ['pill'], input: nothing },
  'task:get': { roles: ['pill', 'settings'], input: nothing },
  'pill:height': { roles: ['pill'], input: z.int().min(40).max(900) },
  /** The pill does not take focus from other apps during a task until the user asks to type. */
  'pill:focus': { roles: ['pill'], input: nothing },
  'pill:hide': { roles: ['pill'], input: nothing },
  'pill:settings': { roles: ['pill'], input: nothing },
  'speech:transcribe': {
    roles: ['pill'],
    // 16 kHz mono samples, at most 60 seconds.
    input: z.instanceof(Float32Array).refine((s) => s.length > 0 && s.length <= 16_000 * 60),
  },
  'settings:get': { roles: ['pill', 'settings'], input: nothing },
  'settings:update': { roles: ['settings'], input: settingsPatchSchema },
  'key:save': { roles: ['settings'], input: z.string().trim().min(8).max(500) },
  'key:delete': { roles: ['settings'], input: nothing },
  'activity:get': { roles: ['settings'], input: nothing },
  'activity:clear': { roles: ['settings'], input: nothing },
  'assistant:get': { roles: ['settings'], input: nothing },
  /** Starts a task from the main window. Approvals still happen in the pill only. */
  'chat:send': { roles: ['settings'], input: z.string().trim().min(1).max(2000) },
  'chat:clear': { roles: ['settings'], input: nothing },
  /** Opens a page that the last answers cite. Any other address is refused. */
  'source:open': { roles: ['pill', 'settings'], input: z.string().max(4000) },
  'speech:install': { roles: ['settings'], input: nothing },
  'speech:remove': { roles: ['settings'], input: nothing },
  'permissions:get': { roles: ['settings'], input: nothing },
  'permissions:open': { roles: ['settings'], input: permissionNameSchema },
  'settings:finish': { roles: ['settings'], input: nothing },
} as const satisfies Record<string, { roles: readonly WindowRole[]; input: z.ZodType }>;

export type RequestName = keyof typeof REQUESTS;
export type RequestInput<N extends RequestName> = z.infer<(typeof REQUESTS)[N]['input']>;

export type Outcome = { ok: true } | { ok: false; message: string };

export interface SettingsView {
  settings: Settings;
  hasKey: boolean;
  hotkey: string;
  voiceHotkey: string;
  hotkeyProblem: string | null;
  speech: SpeechView;
  appVersion: string;
}

export interface SpeechView {
  state: 'missing' | 'downloading' | 'ready' | 'error';
  progress: number;
  sizeMb: number;
  message: string | null;
}

export interface RequestOutput {
  'task:submit': Outcome;
  'task:decide': Outcome;
  'task:stop': Outcome;
  'task:escape': Outcome;
  'task:resume': Outcome;
  'task:next': Outcome;
  'task:get': TaskView;
  'pill:height': Outcome;
  'pill:focus': Outcome;
  'pill:hide': Outcome;
  'pill:settings': Outcome;
  'speech:transcribe': { ok: true; text: string } | { ok: false; message: string };
  'settings:get': SettingsView;
  'settings:update': Outcome;
  'key:save': Outcome;
  'key:delete': Outcome;
  'activity:get': ActivityEntry[];
  'activity:clear': Outcome;
  'assistant:get': AssistantView;
  'chat:send': Outcome;
  'chat:clear': Outcome;
  'source:open': Outcome;
  'speech:install': Outcome;
  'speech:remove': Outcome;
  'permissions:get': Record<PermissionName, PermissionState>;
  'permissions:open': Outcome;
  'settings:finish': Outcome;
}

export interface PushEvents {
  task: TaskView;
  settings: SettingsView;
  overlay: OverlayView;
  assistant: AssistantView;
  /** The main window should show this page. */
  page: Page;
  /** The pill was shown; `listen` asks it to start push-to-talk. */
  shown: { listen: boolean };
}
export const PUSH_CHANNELS = ['task', 'settings', 'overlay', 'shown', 'assistant', 'page'] as const;

type Unsubscribe = () => void;

export interface LinkApi {
  request<N extends RequestName>(
    name: N,
    ...input: RequestInput<N> extends undefined ? [] : [RequestInput<N>]
  ): Promise<RequestOutput[N]>;
  on<E extends keyof PushEvents>(event: E, listener: (value: PushEvents[E]) => void): Unsubscribe;
}
