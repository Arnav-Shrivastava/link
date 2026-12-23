import { isPassive, type Action } from '../../shared/actions';
import type { Rect } from '../../shared/geometry';
import type { Snapshot } from '../../shared/ui-tree';
import { addUsage, type TokenUsage } from '../core/prices';
import type { PlatformAdapter } from '../platform/adapter';
import { normalizeKeys } from '../fast-path/keys';
import { HelperError } from '../platform/helper-client';
import { isBlockedWindow } from '../safety/apps';
import type { AgentTask, RunAgent } from '../task/controller';
import { describe } from '../task/describe';
import type { AskModel } from './client';
import { looksDifferent, type PreparedImage } from './compare';
import { describeScreen, describeSteps, instructionsFor } from './prompt';
import { toDesktop, toolFor, type ImageFrame } from './schema';

export interface AgentOptions {
  adapter: PlatformAdapter;
  askModel: AskModel;
  prepareImage: (png: Buffer) => PreparedImage;
  estimateCost: (model: string, usage: TokenUsage) => number | null;
  /** Time for the app to react before Link looks again. */
  settleMs?: number;
}

interface Observation {
  snapshot: Snapshot;
  frame: ImageFrame;
  image: PreparedImage;
}

const BLOCKED = 'This app is on your blocked list, so Link will not look at it.';

/** Gives a shortcut its one standard spelling, or null if it is not a real one. */
function standard(action: Action | null | undefined): Action | null {
  if (action?.type !== 'hotkey') return action ?? null;
  const keys = normalizeKeys(action.keys);
  return keys && { ...action, keys };
}

/** What the user would notice changing. IDs and positions are left out. */
const digest = (snapshot: Snapshot) =>
  JSON.stringify([
    snapshot.window.handle,
    snapshot.window.title,
    snapshot.elements.map((item) => [item.role, item.name, item.value, item.focused, item.enabled]),
  ]);

/** For guide mode: clocks, counters and other plain text change without the user doing anything. */
const guideDigest = (snapshot: Snapshot) =>
  digest({ ...snapshot, elements: snapshot.elements.filter((item) => item.role !== 'text') });

const changed = (before: Observation | null, after: Observation | null) =>
  !before ||
  !after ||
  digest(before.snapshot) !== digest(after.snapshot) ||
  looksDifferent(before.image.thumbnail, after.image.thumbnail);

/** Identifies an action by what it targets, because element IDs change on every step. */
function signature(action: Action, snapshot: Snapshot | null): string {
  return JSON.stringify(action, (_key, value: unknown) => {
    if (value && typeof value === 'object' && 'by' in value && value.by === 'element') {
      const item = snapshot?.elements.find((entry) => 'id' in value && entry.id === value.id);
      return item ? [item.role, item.name] : value;
    }
    return value;
  });
}

/** Observe, ask for one action, carry it out through the actor, and check the result. */
export function createAgent(options: AgentOptions): RunAgent {
  const { adapter, askModel, settleMs = 600 } = options;

  async function observe(task: AgentTask): Promise<Observation | null> {
    const window = await adapter.getActiveWindow();
    if (!window) return null;
    // Checked before capturing, so a blocked app is never sent anywhere.
    const { blockedApps } = task.settings;
    if (isBlockedWindow(window, blockedApps)) throw new Error(BLOCKED);
    if (window.elevated) {
      throw new Error('This window runs as administrator, so Link will not work in it.');
    }
    const snapshot = await adapter.readUiTree(window.handle);
    const { png, bounds } = await adapter.captureWindow(window.handle);
    // A page can change into a blocked one while Link is looking.
    const now = await adapter.getActiveWindow();
    if ([snapshot.window, now].some((item) => item && isBlockedWindow(item, blockedApps))) {
      throw new Error(BLOCKED);
    }
    const image = options.prepareImage(png);
    return { snapshot, image, frame: { width: image.width, height: image.height, bounds } };
  }

  return async function run(task) {
    const { session, settings } = task;
    const instructions = instructionsFor(session.guide);
    const tool = toolFor(session.guide);
    const requests = [session.goal];
    const steps: string[] = [];
    const failures = new Map<string, number>();
    let usage: TokenUsage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
    let pending: { key: string; text: string; before: Observation } | null = null;
    let invalid = 0;

    const fail = (key: string, text: string, reason: string) => {
      steps.push(`${text}: did not work. ${reason}`);
      const count = (failures.get(key) ?? 0) + 1;
      failures.set(key, count);
      if (count >= 2) throw new Error(`Link stopped because the same step failed twice. ${reason}`);
    };

    for (let step = 0; step < settings.stepLimit;) {
      await session.checkpoint();
      requests.push(...session.takeAdditions());
      if (usage.input + usage.output >= settings.tokenBudget) {
        throw new Error('Link stopped because this task reached your token budget.');
      }
      task.setStatus('thinking');

      let seen: Observation | null;
      try {
        // In the default mode the user approves each step, so the mouse is theirs until then.
        const quiet = session.guide || settings.mode === 'approve_all';
        await adapter.watch(quiet ? 'escape' : 'full');
        seen = await observe(task);
      } catch (error) {
        session.signal.throwIfAborted();
        const again = ['interrupted', 'not_found'];
        if (!(error instanceof HelperError) || !again.includes(error.code)) throw error;
        await session.sleep(350);
        step++;
        continue;
      }

      if (pending) {
        const { key, text, before } = pending;
        pending = null;
        if (changed(before, seen)) steps.push(`${text}: done.`);
        else fail(key, text, 'Nothing changed on the screen.');
      }

      step++;
      const reply = await askModel({
        model: settings.model,
        instructions,
        tool,
        signal: session.signal,
        input: [
          ...requests.map((text, index) => ({
            role: 'user' as const,
            content: [
              {
                type: 'input_text' as const,
                text: `Request from the user${index > 0 ? ' (newest wins)' : ''}:\n${text}`,
              },
            ],
          })),
          {
            role: 'user',
            content: [
              { type: 'input_text', text: describeSteps(steps) },
              {
                type: 'input_text',
                text: describeScreen(seen?.snapshot ?? null, seen?.frame ?? null),
              },
              ...(seen
                ? [
                    {
                      type: 'input_image' as const,
                      image_url: seen.image.dataUrl,
                      detail: 'original' as const,
                    },
                  ]
                : []),
            ],
          },
        ],
      });
      usage = addUsage(usage, reply.usage);
      task.setUsage({
        inputTokens: usage.input,
        outputTokens: usage.output,
        estimatedUsd: options.estimateCost(settings.model, usage),
      });

      // The user moved the mouse or changed their mind meanwhile, so this answer is out of date.
      if ((await session.checkpoint()) || session.hasAdditions()) continue;

      const action = standard(reply.step && toDesktop(reply.step.action, seen?.frame ?? null));
      if (!action || (session.guide && !isPassive(action))) {
        steps.push('Your last reply was not a valid step.');
        if (++invalid >= 2) throw new Error('The model did not give a usable answer. Try again.');
        continue;
      }
      invalid = 0;

      if (action.type === 'done') {
        task.addStep('done', 'Finished')('done');
        return action.summary;
      }
      if (action.type === 'ask') {
        const update = task.addStep('ask', action.question);
        const answer = await task.ask(action.question);
        update('done');
        task.addStep('you', answer)('done');
        requests.push(`(Answering "${action.question}") ${answer}`);
        continue;
      }
      if (action.type === 'wait') {
        const update = task.addStep('wait', 'Wait a moment');
        await session.sleep(action.milliseconds);
        update('done');
        steps.push('Waited.');
        continue;
      }
      if (action.type === 'point' || action.type === 'annotate') {
        const bounds = boundsOf(action, seen?.snapshot ?? null);
        if (!bounds || !seen) {
          fail(signature(action, null), action.label, 'That item is not on the screen.');
          continue;
        }
        const update = task.addStep('point', action.label);
        await task.show(action, bounds);
        if (session.guide) {
          const how = await task.waitForUser(watchForChange(task, seen));
          steps.push(`Showed the user: ${action.label}. ${how}`);
        } else {
          await session.sleep(1500);
          steps.push(`Pointed at: ${action.label}.`);
        }
        task.clearMarks();
        update('done');
        continue;
      }

      const window = seen?.snapshot.window ?? null;
      const named = seen?.snapshot.elements;
      const nameOf = (target: unknown) =>
        named?.find(
          (item) =>
            !!target && typeof target === 'object' && 'id' in target && item.id === target.id,
        )?.name ?? null;
      const text = describe(
        action,
        nameOf('target' in action ? action.target : 'from' in action ? action.from : null),
        nameOf('to' in action ? action.to : null),
      );
      const key = signature(action, seen?.snapshot ?? null);
      const outcome = await task.act(action, window, seen?.snapshot.snapshotId ?? '');
      switch (outcome.state) {
        case 'done':
          await session.sleep(action.type === 'open_app' ? Math.max(settleMs, 1800) : settleMs);
          if (seen) pending = { key, text, before: seen };
          else steps.push(`${text}: done.`);
          break;
        case 'skipped':
          if (session.hasAdditions()) steps.push(`${text}: dropped, the user changed direction.`);
          else fail(key, text, 'The user declined this step.');
          break;
        case 'interrupted':
          steps.push(`${text}: interrupted by the user before it finished.`);
          // The pause arrives as an event, a moment after the refusal.
          await session.sleep(100);
          break;
        case 'failed':
          fail(key, text, outcome.reason);
          break;
      }
    }
    throw new Error(`Link stopped after ${settings.stepLimit} steps, which is your limit.`);
  };

  /** Lets the guide move on by itself when the user has done the step. */
  async function* pollChanges(task: AgentTask, before: Observation) {
    while (!task.session.signal.aborted) {
      await task.session.sleep(1200);
      const now = await observe(task).catch(() => null);
      yield !!now && guideDigest(now.snapshot) !== guideDigest(before.snapshot);
    }
  }
  function watchForChange(task: AgentTask, before: Observation): () => Promise<string> {
    return async () => {
      for await (const moved of pollChanges(task, before)) {
        if (moved || task.session.waitingFor !== 'next') return 'The screen changed.';
      }
      return 'Stopped.';
    };
  }
}

function boundsOf(
  action: Extract<Action, { type: 'point' | 'annotate' }>,
  snapshot: Snapshot | null,
): Rect | null {
  const { target } = action;
  if (target.by === 'element') {
    return snapshot?.elements.find((item) => item.id === target.id)?.bounds ?? null;
  }
  return { x: target.point.x - 24, y: target.point.y - 24, width: 48, height: 48 };
}
