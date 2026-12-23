import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { AssistantView } from '../../shared/assistant';
import type { Settings } from '../../shared/settings';
import { ActivityLog, activitySchema } from '../core/activity';
import { readJson } from '../core/json-file';
import { KeyVault, type Encryption } from '../core/key-vault';
import { errorText } from '../core/redact';
import { SpendGuard, spendSchema } from '../core/spend';
import { openDataKey, Store } from '../core/store';
import type { HistoryEntry, RunAgent } from '../task/controller';
import { ToolRunner } from '../tools/runner';
import type { Tool } from '../tools/tool';
import type { Handlers } from '../ui/ipc';
import { createMemory, memorySchema } from '../memory/memory';
import { createPlanning } from '../planning/feature';
import type { Notice } from '../planning/planner';
import { parseAssistantCommand } from './commands';
import { OK } from './feature';
import { Conversation } from './conversation';
import { runDirect } from './direct';
import { createAssistant, type AssistantOptions } from './loop';

export interface ServiceOptions {
  folder: string;
  encryption: Encryption;
  settings: () => Settings;
  onChange: (view: AssistantView) => void;
  notify: (notice: Notice) => void;
  /** Asks where to save, and writes the file. */
  saveFile: (name: string, content: string) => Promise<void>;
}

/** Opens the encrypted store. If that fails, Link works for now and saves nothing. */
async function openStore(
  folder: string,
  encryption: Encryption,
): Promise<{ store: Store; problem: string | null }> {
  const path = join(folder, 'link.db');
  try {
    const key = await openDataKey(new KeyVault(join(folder, 'data-key.bin'), encryption), path);
    return { store: new Store(path, key), problem: null };
  } catch (error) {
    return {
      store: new Store(':memory:', randomBytes(32)),
      problem: `${errorText(error)} Anything you add now is lost when Link closes.`,
    };
  }
}

const oldHistory = z.array(
  z.object({
    at: z.string(),
    goal: z.string(),
    outcome: z.string(),
    actions: z.array(z.string()),
  }),
);

/** Creates everything behind the assistant and connects it to the windows. */
export async function createServices(options: ServiceOptions) {
  const { store, problem } = await openStore(options.folder, options.encryption);
  const changed = () => {
    options.onChange(view());
  };
  const activity = new ActivityLog(store.collection('activity', activitySchema));
  const spend = new SpendGuard(
    store.collection('spend', spendSchema),
    options.settings,
    undefined,
    changed,
  );
  const conversation = new Conversation(changed);
  const memory = createMemory(
    store.collection('memories', memorySchema),
    changed,
    options.saveFile,
  );
  const planning = createPlanning({
    store,
    notify: options.notify,
    onChange: changed,
    settings: options.settings,
    agenda: () => Promise.resolve([]),
  });
  const tools: Tool[] = [...memory.tools, ...planning.tools];
  const runner = new ToolRunner({ tools: () => tools, settings: options.settings, log: activity });

  const addHistory = (entry: HistoryEntry) => {
    activity.add({
      kind: 'task',
      at: entry.at,
      title: entry.goal,
      outcome: entry.outcome,
      details: entry.actions,
    });
  };
  // Earlier versions kept the history as plain text.
  const historyFile = join(options.folder, 'history.json');
  if (!problem) {
    for (const entry of oldHistory.safeParse(readJson(historyFile)).data ?? []) addHistory(entry);
    rmSync(historyFile, { force: true });
  }

  const view = (): AssistantView => ({
    problem,
    chat: conversation.turns,
    memories: memory.store.list(),
    plan: planning.planner.view,
    spend: spend.view,
  });

  const handlers = {
    ...memory.handlers,
    ...planning.handlers,
    'assistant:get': view,
    'activity:get': () => activity.list(),
    'activity:clear': () => {
      activity.clear();
      return OK;
    },
    'chat:clear': () => {
      conversation.clear();
      return OK;
    },
  } satisfies Partial<Handlers>;

  return {
    spend,
    conversation,
    runner,
    handlers,
    addHistory,
    /** Carries out a clear command without the model. The gate still checks it. */
    localCommand: (text: string): RunAgent | null => {
      const call = parseAssistantCommand(text, new Date());
      return call && runDirect(runner, call);
    },
    start: () => {
      planning.planner.start();
    },
    settingsChanged: () => {
      planning.planner.tick();
      changed();
    },
    createRouter: (
      parts: Pick<AssistantOptions, 'respond' | 'estimateCost' | 'useScreen'>,
    ): RunAgent =>
      createAssistant({ ...parts, runner, conversation, memories: () => memory.store.lines() }),
    dispose: () => {
      planning.planner.stop();
      store.close();
    },
  };
}
