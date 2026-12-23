import type { Action, Target } from '../../shared/actions';
import type { Point, Rect } from '../../shared/geometry';
import type { Inspection } from '../../shared/helper-protocol';
import type { Settings } from '../../shared/settings';
import type { WindowInfo } from '../../shared/ui-tree';
import { matchName } from '../fast-path/match';
import type { PlatformAdapter, WatchMode } from '../platform/adapter';
import { HelperError } from '../platform/helper-client';
import { isBlockedWindow } from '../safety/apps';
import { judge } from '../safety/judge';
import { describe } from './describe';

export interface ApprovalRequest {
  title: string;
  detail: string | null;
  app: string | null;
  reason: string;
  critical: boolean;
  bounds: Rect | null;
}

export type ActOutcome =
  | { state: 'done' }
  | { state: 'skipped' }
  | { state: 'interrupted' }
  /** `final` means that trying again another way would not be right either. */
  | { state: 'failed'; reason: string; final: boolean };

export interface ActContext {
  settings: Settings;
  guide: boolean;
  direct: boolean;
  snapshotId: string | null;
  window: WindowInfo | null;
  signal: AbortSignal;
  /** Shows the approval card and waits for a click. */
  confirm: (request: ApprovalRequest) => Promise<'approve' | 'skip'>;
  /** Called with the live description once the target is known. */
  onDescribed: (text: string) => void;
}

export interface ActorScreen {
  /** Lets clicks and hit tests reach the app underneath Link's own windows. */
  passThrough<T>(work: () => Promise<T>): Promise<T>;
  /** Moves the on-screen pointer to the target before Link acts. */
  pointAt(bounds: Rect, label: string | null): Promise<void>;
}

const centre = (rect: Rect): Point => ({
  x: Math.round(rect.x + rect.width / 2),
  y: Math.round(rect.y + rect.height / 2),
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const REFUSALS = new Set([
  'blocked_password_field',
  'blocked_elevated_window',
  'blocked_secure_input',
  'permission_missing',
]);

interface Resolved {
  target: Inspection | null;
  second: Inspection | null;
}

/** What must still be true after the user approves. */
const fingerprint = ({ target, second }: Resolved) =>
  JSON.stringify(
    [target, second].map((item) => [
      item?.element?.role,
      item?.element?.name,
      item?.element?.isPassword,
      item?.element?.enabled,
      item?.window?.handle,
      item?.window?.title,
      item?.covered,
    ]),
  );

/**
 * The only code that sends input to other apps. Every action is resolved against the live screen,
 * judged, approved if needed, resolved again, and only then carried out.
 */
export class Actor {
  constructor(
    private readonly adapter: PlatformAdapter,
    private readonly screen: ActorScreen,
  ) {}

  async perform(requested: Action, context: ActContext): Promise<ActOutcome> {
    try {
      return await this.#perform(requested, context);
    } catch (error) {
      context.signal.throwIfAborted();
      if (!(error instanceof HelperError)) throw error;
      if (error.code === 'interrupted') return { state: 'interrupted' };
      return { state: 'failed', reason: error.message, final: REFUSALS.has(error.code) };
    }
  }

  async #perform(requested: Action, context: ActContext): Promise<ActOutcome> {
    const { settings, signal, window } = context;
    const blocked = settings.blockedApps;
    const named = await this.#findNamed(requested);
    if (named === null) {
      const name = 'name' in requested ? requested.name : 'that';
      return { state: 'failed', reason: `Link could not find ${name}.`, final: false };
    }
    const action = named.action;

    // Do not even focus or inspect a window that is off limits.
    const allowedWindow =
      !!window && !window.elevated && !isBlockedWindow(window, blocked) && !context.guide;
    const needsWindow = !named.run;
    if (needsWindow && allowedWindow && settings.mode !== 'guide_only') {
      await this.adapter.focusWindow(window.handle);
    }
    const resolve = () =>
      needsWindow && allowedWindow
        ? this.#resolve(action, context)
        : Promise.resolve<Resolved>({ target: null, second: null });
    let resolved = await resolve();
    const text = describe(
      action,
      resolved.target?.element?.name || null,
      resolved.second?.element?.name || null,
    );
    context.onDescribed(text);

    const verdict = judge({
      action,
      ...resolved,
      window: needsWindow ? window : (named.window ?? null),
      mode: settings.mode,
      guide: context.guide,
      direct: context.direct,
      blockedApps: blocked,
    });
    if (verdict.kind === 'deny') return { state: 'failed', reason: verdict.reason, final: true };

    if (verdict.kind === 'confirm') {
      const decision = await context.confirm({
        title: text,
        detail: action.type === 'type' ? action.text : null,
        app: needsWindow ? (window?.title ?? null) : null,
        reason: verdict.reason,
        critical: verdict.critical,
        bounds: resolved.target?.element?.bounds ?? null,
      });
      signal.throwIfAborted();
      if (decision === 'skip') return { state: 'skipped' };
      // Give the user's hand time to leave the mouse after clicking Approve.
      await sleep(400);
      if (needsWindow && window) await this.adapter.focusWindow(window.handle);
      const before = fingerprint(resolved);
      resolved = await resolve();
      if (fingerprint(resolved) !== before) {
        return {
          state: 'failed',
          reason: 'The screen changed while you were deciding, so Link did not act.',
          final: false,
        };
      }
    }

    signal.throwIfAborted();
    await this.adapter.watch(watchModeFor(action, context.direct));
    if (named.run) await named.run();
    else if (window) await this.#execute(action, window, resolved, context);
    signal.throwIfAborted();
    return { state: 'done' };
  }

  /** Finds the real app or window for a name, so that the judge sees what would open. */
  async #findNamed(action: Action): Promise<{
    action: Action;
    window?: WindowInfo;
    run?: () => Promise<void>;
  } | null> {
    if (action.type === 'open_app') {
      const app = matchName(action.name, await this.adapter.listApps(), (item) => item.name);
      if (!app) return null;
      return {
        action: { ...action, name: app.name },
        run: () => this.adapter.launchApp(app.id),
      };
    }
    if (action.type === 'switch_app') {
      const windows = await this.adapter.listWindows();
      const found =
        matchName(action.name, windows, (item) => item.appName) ??
        matchName(action.name, windows, (item) => item.title);
      if (!found) return null;
      return {
        action: { ...action, name: found.title },
        window: found,
        run: () => this.adapter.focusWindow(found.handle),
      };
    }
    return { action };
  }

  async #resolve(action: Action, { snapshotId, window }: ActContext): Promise<Resolved> {
    const inspect = (target: Target) => {
      if (target.by === 'point') return this.adapter.inspect({ by: 'point', point: target.point });
      if (!snapshotId) throw new HelperError('stale_snapshot', 'Link has not looked yet.');
      return this.adapter.inspect({ by: 'element', snapshotId, id: target.id });
    };
    return this.screen.passThrough(async () => {
      if (action.type === 'drag') {
        return { target: await inspect(action.from), second: await inspect(action.to) };
      }
      if (action.type === 'hotkey') {
        return { target: await this.adapter.inspect({ by: 'focus' }), second: null };
      }
      if ('target' in action && action.target) {
        return { target: await inspect(action.target), second: null };
      }
      if (action.type === 'type') {
        return { target: await this.adapter.inspect({ by: 'focus' }), second: null };
      }
      if (action.type === 'scroll' && window) {
        const point = centre(window.bounds);
        return { target: await this.adapter.inspect({ by: 'point', point }), second: null };
      }
      return { target: null, second: null };
    });
  }

  async #execute(
    action: Action,
    window: WindowInfo,
    { target, second }: Resolved,
    { signal, direct }: ActContext,
  ): Promise<void> {
    const pointOf = (wanted: Target | null, live: Inspection | null): Point => {
      if (wanted?.by === 'point') return wanted.point;
      return centre(wanted && live?.element ? live.element.bounds : window.bounds);
    };
    const { handle } = window;
    const show = async (point: Point, live: Inspection | null) => {
      if (direct && action.type === 'scroll') return;
      const bounds = live?.element?.bounds ?? { ...point, width: 1, height: 1 };
      await this.screen.pointAt(bounds, null);
      signal.throwIfAborted();
    };

    switch (action.type) {
      case 'click':
      case 'double_click':
      case 'right_click': {
        const point = pointOf(action.target, target);
        await show(point, target);
        const button = action.type === 'right_click' ? 'right' : 'left';
        const count = action.type === 'double_click' ? 2 : 1;
        await this.screen.passThrough(() => this.adapter.click(handle, point, button, count));
        return;
      }
      case 'type':
        if (action.target && !target?.element?.focused) {
          const point = pointOf(action.target, target);
          await show(point, target);
          await this.screen.passThrough(() => this.adapter.click(handle, point, 'left', 1));
          await sleep(120);
          signal.throwIfAborted();
        }
        await this.adapter.typeText(handle, action.text);
        return;
      case 'hotkey':
        await this.adapter.pressKeys(handle, action.keys);
        return;
      case 'scroll': {
        const point = pointOf(action.target, target);
        await show(point, target);
        const sign = action.direction === 'up' || action.direction === 'left' ? -1 : 1;
        const vertical = action.direction === 'up' || action.direction === 'down';
        await this.screen.passThrough(() =>
          this.adapter.scroll(
            handle,
            point,
            vertical ? 0 : sign * action.amount,
            vertical ? sign * action.amount : 0,
          ),
        );
        return;
      }
      case 'drag': {
        const from = pointOf(action.from, target);
        const to = pointOf(action.to, second);
        await show(from, target);
        await this.screen.passThrough(() => this.adapter.drag(handle, from, to));
        return;
      }
      default:
        throw new Error(`Not an input action: ${action.type}`);
    }
  }
}

/**
 * A quick command that the user has just given is over in a moment, and they often still have a
 * hand on the mouse. Everything else pauses when the mouse moves.
 */
function watchModeFor(action: Action, direct: boolean): WatchMode {
  const quick = ['scroll', 'open_app', 'switch_app'].includes(action.type);
  return direct && quick ? 'escape' : 'full';
}
