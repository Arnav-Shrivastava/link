import { z } from 'zod';
import {
  GOOGLE_ACCESS,
  MEMORY_KINDS,
  STUDY_RATINGS,
  REPEATS,
  type ActivityEntry,
  type AssistantView,
  type StudyCard,
  type Page,
} from './assistant';
import { routineSchema } from './routines';
import { settingsPatchSchema, type Settings } from './settings';
import type { OverlayView, TaskView } from './task';

export type WindowRole = 'pill' | 'settings' | 'overlay';

export const permissionNameSchema = z.enum(['accessibility', 'screen_recording', 'microphone']);
export type PermissionName = z.infer<typeof permissionNameSchema>;
export type PermissionState = 'granted' | 'missing' | 'not_required';

const nothing = z.undefined();
const id = z.string().min(1).max(100);
const secret = z.string().trim().min(8).max(1000);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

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
  'memory:save': {
    roles: ['settings'],
    input: z.strictObject({
      id: id.nullable(),
      kind: z.enum(MEMORY_KINDS),
      text: z.string().trim().min(1).max(500),
    }),
  },
  'memory:delete': { roles: ['settings'], input: id },
  'memory:clear': { roles: ['settings'], input: nothing },
  'memory:export': { roles: ['settings'], input: nothing },
  'plan:task': {
    roles: ['settings'],
    input: z.strictObject({
      id: id.nullable(),
      title: z.string().trim().min(1).max(300),
      due: localDate.nullable(),
    }),
  },
  'plan:toggle': { roles: ['settings'], input: id },
  'plan:note': {
    roles: ['settings'],
    input: z.strictObject({ id: id.nullable(), text: z.string().trim().min(1).max(5000) }),
  },
  'plan:remind': {
    roles: ['settings'],
    input: z.strictObject({
      text: z.string().trim().min(1).max(300),
      at: localTime,
      repeat: z.enum(REPEATS),
    }),
  },
  'plan:snooze': { roles: ['settings'], input: id },
  'plan:timer': {
    roles: ['settings'],
    input: z.strictObject({
      label: z.string().trim().max(100),
      kind: z.enum(['timer', 'focus']),
      minutes: z.number().min(0.01).max(1440),
      breakMinutes: z.number().min(0).max(60),
    }),
  },
  'plan:remove': {
    roles: ['settings'],
    input: z.strictObject({ kind: z.enum(['task', 'note', 'reminder', 'timer']), id }),
  },
  'plan:brief': { roles: ['settings'], input: z.enum(['morning', 'evening']) },
  /** Opens the system's folder picker. The window never names a path itself. */
  'files:add': { roles: ['settings'], input: nothing },
  'files:remove': { roles: ['settings'], input: id },
  'files:undo': { roles: ['settings'], input: nothing },
  'study:import': { roles: ['settings'], input: nothing },
  'study:cancel': { roles: ['settings'], input: nothing },
  'study:cards': { roles: ['settings'], input: id },
  'study:review': {
    roles: ['settings'],
    input: z.strictObject({ cardId: id, rating: z.enum(STUDY_RATINGS) }),
  },
  'study:plan': {
    roles: ['settings'],
    input: z.strictObject({
      deckId: id,
      examDate: localDate,
      sessions: z.int().min(1).max(30),
    }),
  },
  'study:delete': { roles: ['settings'], input: id },
  'service:connect': {
    roles: ['settings'],
    input: z.discriminatedUnion('service', [
      z.strictObject({
        service: z.literal('google'),
        clientId: secret,
        clientSecret: secret,
        access: z.array(z.enum(GOOGLE_ACCESS)).min(1),
      }),
      z.strictObject({ service: z.literal('github'), token: secret.nullable() }),
      z.strictObject({ service: z.literal('notion'), token: secret }),
      z.strictObject({ service: z.literal('spotify'), clientId: secret }),
      z.strictObject({ service: z.literal('home'), url: z.url().max(300), token: secret }),
    ]),
  },
  'service:reconnect': { roles: ['settings'], input: z.enum(['google', 'spotify']) },
  'service:disconnect': {
    roles: ['settings'],
    input: z.enum(['google', 'spotify', 'github', 'notion', 'home']),
  },
  'project:add': { roles: ['settings'], input: nothing },
  'project:remove': { roles: ['settings'], input: id },
  'project:approve': {
    roles: ['settings'],
    input: z.strictObject({ projectId: id, command: z.string().trim().min(1).max(200) }),
  },
  'project:revoke': {
    roles: ['settings'],
    input: z.strictObject({ projectId: id, commandId: id }),
  },
  'routine:save': {
    roles: ['settings'],
    input: routineSchema.extend({ id: id.nullable() }),
  },
  'routine:delete': { roles: ['settings'], input: id },
  'routine:run': { roles: ['settings'], input: id },
  'extension:add': {
    roles: ['settings'],
    input: z.strictObject({
      name: z.string().trim().min(1).max(60),
      from: z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('web'),
          url: z.url().max(500),
          token: secret.nullable(),
        }),
        z.strictObject({
          kind: z.literal('program'),
          command: z.string().trim().min(1).max(500),
          args: z.array(z.string().max(500)).max(30),
        }),
      ]),
    }),
  },
  'extension:remove': { roles: ['settings'], input: id },
  'extension:turn': { roles: ['settings'], input: z.strictObject({ id, on: z.boolean() }) },
  'extension:allow': {
    roles: ['settings'],
    input: z.strictObject({ id, tool: z.string().min(1).max(200), allowed: z.boolean() }),
  },
  /** The pill is reading an answer aloud, so Esc has to work even in another app. */
  'speech:speaking': { roles: ['pill'], input: z.boolean() },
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

/** Requests that return something other than whether they worked. */
interface SpecialOutput {
  'task:get': TaskView;
  'speech:transcribe': { ok: true; text: string } | { ok: false; message: string };
  'settings:get': SettingsView;
  'activity:get': ActivityEntry[];
  'assistant:get': AssistantView;
  'study:cards': StudyCard[];
  'permissions:get': Record<PermissionName, PermissionState>;
}
export type RequestOutput = {
  [N in RequestName]: N extends keyof SpecialOutput ? SpecialOutput[N] : Outcome;
};

export interface PushEvents {
  task: TaskView;
  settings: SettingsView;
  overlay: OverlayView;
  assistant: AssistantView;
  /** The main window should show this page. */
  page: Page;
  /** The pill was shown; `listen` asks it to start push-to-talk. */
  shown: { listen: boolean };
  /** Stop reading aloud. */
  quiet: null;
}
export const PUSH_CHANNELS = [
  'task',
  'settings',
  'overlay',
  'shown',
  'assistant',
  'page',
  'quiet',
] as const;

type Unsubscribe = () => void;

export interface LinkApi {
  request<N extends RequestName>(
    name: N,
    ...input: RequestInput<N> extends undefined ? [] : [RequestInput<N>]
  ): Promise<RequestOutput[N]>;
  on<E extends keyof PushEvents>(event: E, listener: (value: PushEvents[E]) => void): Unsubscribe;
}
