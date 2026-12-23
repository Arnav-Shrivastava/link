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
import type { Respond } from '../core/openai';
import { localDay, SpendGuard, spendSchema } from '../core/spend';
import { openDataKey, Store } from '../core/store';
import type { HistoryEntry, RunAgent } from '../task/controller';
import { Taint, ToolRunner } from '../tools/runner';
import type { Tool } from '../tools/tool';
import type { Handlers } from '../ui/ipc';
import { createChecks, type ChecksOptions } from '../developer/checks';
import { Extensions } from '../extensions/extensions';
import { createRoutines } from '../routines/routines';
import { createFiles } from '../files/files';
import { createHub } from '../integrations/hub';
import { knowledgeTools, type KnowledgeOptions } from '../knowledge/tools';
import type { PlatformAdapter } from '../platform/adapter';
import { createStudy } from '../study/study';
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
  adapter: PlatformAdapter;
  prepareImage: KnowledgeOptions['prepareImage'];
  /** Builds the connection to the model once there is a budget to check. */
  createRespond: (spend: SpendGuard) => Respond;
  openBrowser: (url: string) => Promise<void>;
  pickFolder: () => Promise<string | null>;
  pickPdf: () => Promise<string | null>;
  readPdf: (data: Uint8Array) => Promise<string[]>;
  /** Folders with Link's own data, which stay closed to the file tools. */
  privateFolders: string[];
  runCommand: ChecksOptions['run'];
  testServer: string | null;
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
  const respond = options.createRespond(spend);
  const hub = await createHub({ ...options, onChange: changed });
  const planning = createPlanning({
    store,
    notify: options.notify,
    onChange: changed,
    settings: options.settings,
    agenda: () => agenda(),
  });
  const files = createFiles({
    store,
    onChange: changed,
    pickFolder: options.pickFolder,
    readPdf: options.readPdf,
    forbidden: options.privateFolders,
  });
  const study = createStudy({
    store,
    respond,
    model: () => options.settings().model,
    readPdf: options.readPdf,
    pickPdf: options.pickPdf,
    onChange: changed,
    addTask: (title, due) => planning.planner.saveTask({ id: null, title, due }),
  });
  const fixed: Tool[] = [
    ...memory.tools,
    ...planning.tools,
    ...knowledgeTools({
      respond,
      adapter: options.adapter,
      prepareImage: options.prepareImage,
      settings: options.settings,
    }),
  ];
  const checks = createChecks({
    store,
    onChange: changed,
    pickFolder: options.pickFolder,
    run: options.runCommand,
  });
  const extensions = new Extensions(hub.secrets, changed);
  await extensions.load();
  const tools = (): Tool[] => [
    ...fixed,
    ...files.tools(),
    ...hub.tools(),
    ...checks.tools(),
    ...extensions.tools(),
  ];
  const runner = new ToolRunner({ tools, settings: options.settings, log: activity });
  const routines = createRoutines(store, () => runner, changed);

  /** Today's events for the brief. Runs in the background, so the gate allows reading only. */
  const agenda = async (): Promise<string[]> => {
    if (!hub.google.allows('calendar')) return [];
    const day = localDay(new Date());
    const outcome = await runner.call(
      'calendar_events',
      { from: `${day}T00:00`, to: `${day}T23:59` },
      {
        origin: 'background',
        taint: new Taint(),
        guide: false,
        signal: AbortSignal.timeout(30_000),
        confirm: null,
      },
    );
    if (outcome.state !== 'done') return [outcome.reason];
    if (outcome.result.text === 'There are no events.') return [];
    return outcome.result.text.split('\n').map((line) =>
      line
        .replace(/^[^:|]*: /, '')
        .replace(/ \| \[id .*$/, '')
        .replaceAll(' | ', ', '),
    );
  };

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
    files: files.files.view,
    connections: hub.view(),
    projects: checks.view(),
    extensions: extensions.view,
    routines: routines.view(),
    study: { decks: study.study.decks, progress: study.study.progress },
    spend: spend.view,
  });

  const handlers = {
    ...memory.handlers,
    ...planning.handlers,
    ...files.handlers,
    ...study.handlers,
    ...hub.handlers,
    ...checks.handlers,
    ...routines.handlers,
    ...extensions.handlers,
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
    respond,
    conversation,
    runner,
    handlers,
    addHistory,
    routines: routines.view,
    /** Carries out a clear command without the model. The gate still checks it. */
    localCommand: (text: string): RunAgent | null => {
      const routine = routines.command(text);
      if (routine) return routine;
      const call = parseAssistantCommand(text, new Date());
      return call && runDirect(runner, call);
    },
    start: () => {
      planning.planner.start();
      extensions.start();
    },
    settingsChanged: () => {
      planning.planner.tick();
      if (options.settings().paused) study.cancel();
      changed();
    },
    createRouter: (parts: Pick<AssistantOptions, 'estimateCost' | 'useScreen'>): RunAgent =>
      createAssistant({
        ...parts,
        respond,
        runner,
        conversation,
        memories: () => memory.store.lines(),
      }),
    dispose: () => {
      planning.planner.stop();
      extensions.dispose();
      store.close();
    },
  };
}
