import type { Action } from '../../shared/actions';
import type { Outcome } from '../../shared/ipc';
import type { Settings } from '../../shared/settings';
import {
  IDLE_TASK,
  isRunning,
  type StepIcon,
  type StepView,
  type TaskStatus,
  type TaskView,
  type Source,
} from '../../shared/task';
import type { Rect } from '../../shared/geometry';
import { errorText } from '../core/redact';
import { asksForGuide, parseCommand } from '../fast-path/parse';
import type { PlatformAdapter } from '../platform/adapter';
import {
  Actor,
  type ActContext,
  type ActorScreen,
  type ActOutcome,
  type ApprovalRequest,
} from './actor';
import { ICONS } from './describe';
import { Session, Stopped } from './session';

export type MarkAction = Extract<Action, { type: 'point' | 'annotate' }>;

export interface TaskScreen extends ActorScreen {
  /** Highlights the target of an approval. */
  highlight(bounds: Rect, critical: boolean): void;
  /** Points at something for the user, with a label. */
  annotate(action: MarkAction, bounds: Rect): Promise<void>;
  clear(): void;
  /** While working, the pill must not take focus from the app that Link is using. */
  setWorking(working: boolean): void;
  hidePill(): void;
}

/** Runs a goal that needs the model. Added by the smart path. */
export type RunAgent = (task: AgentTask) => Promise<string>;

export interface AgentTask {
  session: Session;
  settings: Settings;
  /** The user asked to be shown how, rather than having chosen "Guide only" in Settings. */
  guideRequested: boolean;
  act: (action: Action, window: ActContext['window'], snapshotId: string) => Promise<ActOutcome>;
  /** An action that the user named themselves, judged as a direct command. */
  actDirect: (action: Action) => Promise<ActOutcome>;
  ask: (question: string) => Promise<string>;
  /** Shows the approval card and waits for a click. */
  confirm: (request: ApprovalRequest) => Promise<'approve' | 'skip'>;
  setSources: (sources: Source[]) => void;
  setStatus: (status: TaskStatus, message?: string | null) => void;
  addStep: (icon: StepIcon, text: string) => (state: StepView['state'], text?: string) => void;
  setUsage: (usage: TaskView['usage']) => void;
  show: (action: MarkAction, bounds: Rect) => Promise<void>;
  clearMarks: () => void;
  /** Guide mode: waits for "Next step", or for the screen to change. */
  waitForUser: (change: () => Promise<string>) => Promise<string>;
}

export interface HistoryEntry {
  at: string;
  goal: string;
  outcome: string;
  actions: string[];
}

export interface ControllerOptions {
  adapter: PlatformAdapter;
  screen: TaskScreen;
  settings: () => Settings;
  macKeys: boolean;
  addHistory: (entry: HistoryEntry) => void;
  onChange: (view: TaskView) => void;
  runAgent: RunAgent | null;
  /** Finds a request that Link can carry out without the model, such as "timer 5 minutes". */
  localCommand?: (text: string) => RunAgent | null;
  /** Stops an answer that is being read aloud. */
  onQuiet?: () => void;
}

const OK: Outcome = { ok: true };
const SAME_PRESS_MS = 150;
const TWICE_MS = 1500;

export class TaskController {
  #view: TaskView = IDLE_TASK;
  #session: Session | null = null;
  #nextId = 1;
  #guideRequested = false;
  #lastEscape = 0;
  #stoppedAt = 0;
  #speaking = false;
  readonly #actor: Actor;

  constructor(private readonly options: ControllerOptions) {
    this.#actor = new Actor(options.adapter, options.screen);
    options.adapter.onInterrupt((reason) => {
      if (reason === 'escape') this.escape();
      else this.pause('Paused because you moved the mouse.');
    });
  }

  get view(): TaskView {
    return this.#view;
  }

  submit(text: string, wantsGuide: boolean, spoken = false): Outcome {
    const command = parseCommand(text, this.options.macKeys);
    if (this.#session) return this.#redirect(this.#session, text, command);
    if (command?.kind === 'control') return OK;

    const settings = this.options.settings();
    if (settings.paused) {
      return { ok: false, message: 'Link is paused. Resume it from the tray.' };
    }
    const requested = wantsGuide || asksForGuide(text);
    const guide = requested || settings.mode === 'guide_only';
    const session = new Session(text, guide);
    this.#session = session;
    this.#set({ ...IDLE_TASK, status: 'thinking', goal: text, guide, spoken });
    this.#guideRequested = requested;
    const local = requested ? null : (this.options.localCommand?.(text) ?? null);
    void this.#run(session, settings, guide || local ? null : (command?.action ?? null), local);
    return OK;
  }

  decide(id: number, decision: 'approve' | 'skip'): Outcome {
    // A late click on an old card must not approve the next action.
    if (this.#view.approval?.id !== id || !this.#session?.answer('approval', decision)) {
      return { ok: false, message: 'That approval is no longer needed.' };
    }
    return OK;
  }

  next(): Outcome {
    this.#session?.answer('next', 'next');
    return OK;
  }

  stop(): Outcome {
    this.#session?.stop();
    return OK;
  }

  pause(message = 'Paused.'): Outcome {
    const session = this.#session;
    if (!session || session.waitingFor || session.paused) return OK;
    session.pause();
    this.#set({ status: 'paused', message });
    return OK;
  }

  resume(): Outcome {
    if (this.#session?.paused) {
      this.#set({ status: 'thinking', message: null });
      this.#session.resume();
    }
    return OK;
  }

  /** Esc stops a running task. A second Esc soon after also closes the pill. */
  escape(): Outcome {
    const now = Date.now();
    // The helper and the pill can both report one press, and a held key repeats.
    const samePress = now - this.#lastEscape < SAME_PRESS_MS;
    this.#lastEscape = now;
    if (samePress) return OK;
    if (this.#speaking) {
      this.setSpeaking(false);
      this.options.onQuiet?.();
      // Silence is what this press was for, unless a task is running too.
      if (!this.#session) return OK;
    }
    if (this.#session) this.stop();
    else if (now - this.#stoppedAt < TWICE_MS || !isRunning(this.#view.status)) {
      this.options.screen.hidePill();
    }
    return OK;
  }

  /** Keeps Esc working in every app while an answer is read aloud. */
  setSpeaking(speaking: boolean): Outcome {
    if (this.#speaking === speaking) return OK;
    this.#speaking = speaking;
    // A running task watches for Esc itself.
    if (!this.#session) {
      void this.options.adapter.watch(speaking ? 'escape' : 'off').catch(() => undefined);
    }
    return OK;
  }

  #redirect(session: Session, text: string, command: ReturnType<typeof parseCommand>): Outcome {
    if (command?.kind === 'control') {
      if (command.control === 'stop') return this.stop();
      return command.control === 'pause' ? this.pause() : this.resume();
    }
    if (session.answer('answer', text)) return OK;
    session.add(text);
    this.#addStep('you', text)('done');
    // The pending action belonged to the old direction.
    session.answer('approval', 'skip');
    session.answer('next', 'next');
    this.resume();
    return OK;
  }

  async #run(
    session: Session,
    settings: Settings,
    direct: Action | null,
    local: RunAgent | null,
  ): Promise<void> {
    const { adapter, screen, runAgent } = this.options;
    let status: TaskStatus = 'done';
    let message: string;
    screen.setWorking(true);
    try {
      if (await adapter.isElevated()) {
        throw new Error('Link does not work as administrator. Close it and start it normally.');
      }
      // Esc must work before anything else happens.
      await adapter.watch('escape');
      const result = direct ? await this.#runDirect(session, settings, direct) : null;
      if (result !== null) message = result;
      else if (local) message = await local(this.#agentTask(session, settings));
      else if (runAgent) message = await runAgent(this.#agentTask(session, settings));
      else throw new Error('Link does not know that command yet.');
    } catch (error) {
      const stopped = session.signal.aborted || error instanceof Stopped;
      status = stopped ? 'stopped' : 'error';
      message = stopped ? 'Stopped.' : errorText(error);
    }

    this.#session = null;
    screen.clear();
    screen.setWorking(false);
    const steps = this.#view.steps.map((step) =>
      step.state === 'running' ? { ...step, state: 'skipped' as const } : step,
    );
    this.#set({ status, message, steps, approval: null });
    this.options.addHistory({
      at: new Date().toISOString(),
      // The words to type are part of this kind of goal, and they may be private.
      goal: direct?.type === 'type' ? 'Type some text' : session.goal,
      outcome: message,
      actions: session.actions,
    });
    if (status === 'stopped') this.#stoppedAt = Date.now();
    await this.#stopWatching(status === 'stopped');
  }

  /** Keeps listening for a second Esc briefly, then removes the hooks. */
  async #stopWatching(waitForSecondEscape: boolean): Promise<void> {
    const { adapter } = this.options;
    try {
      if (waitForSecondEscape) {
        await new Promise((resolve) => setTimeout(resolve, TWICE_MS));
      }
      if (!this.#session) await adapter.watch(this.#speaking ? 'escape' : 'off');
    } catch {
      // The helper has stopped, and its hooks went with it.
    }
  }

  /** Returns null when the command needs the smart path after all. */
  async #runDirect(session: Session, settings: Settings, action: Action): Promise<string | null> {
    const window = await this.options.adapter.getActiveWindow();
    const outcome = await this.#act(session, settings, action, window, null, true);
    switch (outcome.state) {
      case 'done':
        return 'Done.';
      case 'skipped':
        return 'Skipped.';
      case 'interrupted':
        session.signal.throwIfAborted();
        return 'Stopped because you moved the mouse.';
      case 'failed':
        if (action.type === 'open_app' && !outcome.final && this.options.runAgent) {
          this.#set({ steps: [] });
          session.actions.length = 0;
          return null;
        }
        throw new Error(outcome.reason);
    }
  }

  #agentTask(session: Session, settings: Settings): AgentTask {
    return {
      session,
      settings,
      guideRequested: this.#guideRequested,
      act: (action, window, snapshotId) =>
        this.#act(session, settings, action, window, snapshotId, false),
      actDirect: async (action) => {
        const window = await this.options.adapter.getActiveWindow();
        return this.#act(session, settings, action, window, null, true);
      },
      confirm: (request) => this.#confirm(session, request),
      setSources: (sources) => {
        this.#set({ sources: [...sources] });
      },
      ask: async (question) => {
        this.#set({ status: 'asking', message: question });
        const answer = await session.waitFor('answer');
        this.#set({ status: 'thinking', message: null });
        return answer;
      },
      setStatus: (status, message = null) => {
        if (!session.paused) this.#set({ status, message });
      },
      addStep: (icon, text) => this.#addStep(icon, text),
      setUsage: (usage) => {
        this.#set({ usage });
      },
      show: (action, bounds) => {
        session.actions.push(`Showed: ${action.label}`);
        return this.options.screen.annotate(action, bounds);
      },
      clearMarks: () => {
        this.options.screen.clear();
      },
      waitForUser: async (change) => {
        this.#set({ status: 'guiding', message: null });
        // Start waiting first, so that the watcher can see when the wait is over.
        const waiting = session.waitFor('next', Promise.resolve().then(change));
        const how = await waiting;
        this.#set({ status: 'thinking' });
        return how === 'next' ? 'The user says they did it.' : how;
      },
    };
  }

  async #act(
    session: Session,
    settings: Settings,
    action: Action,
    window: ActContext['window'],
    snapshotId: string | null,
    direct: boolean,
  ): Promise<ActOutcome> {
    const update = this.#addStep(ICONS[action.type], 'Checking the target');
    let text = '';
    this.#set({ status: 'acting', message: null });
    const outcome = await this.#actor.perform(action, {
      settings,
      guide: session.guide,
      direct,
      snapshotId,
      window,
      signal: session.signal,
      onDescribed: (described) => {
        text = described;
        update('running', described);
      },
      confirm: (request) => this.#confirm(session, request),
    });
    const state = { done: 'done', skipped: 'skipped', interrupted: 'skipped', failed: 'failed' };
    update(state[outcome.state] as StepView['state']);
    if (text) session.actions.push(outcome.state === 'done' ? text : `${text} (${outcome.state})`);
    return outcome;
  }

  /** Shows the approval card. Only a click in the pill can approve it. */
  async #confirm(
    session: Session,
    { bounds, ...request }: ApprovalRequest,
  ): Promise<'approve' | 'skip'> {
    const { adapter, screen } = this.options;
    // The user needs the mouse to answer, so only Esc interrupts here.
    await adapter.watch('escape');
    if (bounds) screen.highlight(bounds, request.critical);
    this.#set({ status: 'approval', approval: { id: this.#nextId++, ...request } });
    try {
      return (await session.waitFor('approval')) === 'approve' ? 'approve' : 'skip';
    } finally {
      screen.clear();
      this.#set({ status: 'acting', approval: null });
    }
  }

  #addStep(icon: StepIcon, text: string): (state: StepView['state'], text?: string) => void {
    const step: StepView = { id: this.#nextId++, icon, text, state: 'running' };
    this.#set({ steps: [...this.#view.steps, step] });
    return (state, nextText) => {
      this.#set({
        steps: this.#view.steps.map((item) =>
          item.id === step.id ? { ...item, state, text: nextText ?? item.text } : item,
        ),
      });
    };
  }

  #set(change: Partial<TaskView>): void {
    this.#view = { ...this.#view, ...change };
    this.options.onChange(this.#view);
  }
}
