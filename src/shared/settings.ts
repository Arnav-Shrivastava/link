import { z } from 'zod';

export const DEFAULT_MODEL = 'gpt-6.1-terra';

export const approvalModeSchema = z.enum(['approve_all', 'approve_risky', 'guide_only']);

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const accelerator = z.string().min(1).max(60);

export const settingsSchema = z.strictObject({
  version: z.literal(1),
  onboarded: z.boolean(),
  mode: approvalModeSchema,
  model: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._:/-]{1,100}$/, 'Use a model ID such as gpt-6.1-terra.'),
  stepLimit: z.int().min(1).max(100),
  tokenBudget: z.int().min(5_000).max(5_000_000),
  /** Null means the default for this operating system. */
  hotkey: accelerator.nullable(),
  voiceHotkey: accelerator.nullable(),
  theme: z.enum(['system', 'light', 'dark']),
  speechEngine: z.enum(['local', 'openai']),
  /** Added to the built-in blocklist, which cannot be switched off. */
  blockedApps: z.array(z.string().trim().min(2).max(100)).max(100),
  /** Estimated US dollars. Link checks both before every paid request. */
  dailyCapUsd: z.number().min(0).max(1000),
  monthlyCapUsd: z.number().min(0).max(10_000),
  /** "Pause everything" in the tray. */
  paused: z.boolean(),
  /** Local times such as 08:30, or null for off. */
  morningBrief: clock.nullable(),
  eveningRecap: clock.nullable(),
  startAtLogin: z.boolean(),
  /** `voice` speaks an answer only when the request was spoken. */
  spokenReplies: z.enum(['off', 'voice', 'always']),
  /** 1 is the normal speed. */
  speechRate: z.number().min(0.5).max(2),
});

export type Settings = z.infer<typeof settingsSchema>;
export type ApprovalMode = Settings['mode'];

export const settingsPatchSchema = settingsSchema.omit({ version: true }).partial();
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  onboarded: false,
  mode: 'approve_all',
  model: DEFAULT_MODEL,
  stepLimit: 25,
  tokenBudget: 200_000,
  hotkey: null,
  voiceHotkey: null,
  theme: 'system',
  speechEngine: 'local',
  blockedApps: [],
  dailyCapUsd: 1,
  monthlyCapUsd: 10,
  paused: false,
  morningBrief: null,
  eveningRecap: null,
  startAtLogin: false,
  spokenReplies: 'voice',
  speechRate: 1,
};
