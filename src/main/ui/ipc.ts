import { ipcMain } from 'electron';
import {
  REQUESTS,
  type RequestInput,
  type RequestName,
  type RequestOutput,
  type WindowRole,
} from '../../shared/ipc';
import { isOwnPage } from './pages';

export type Handlers = {
  [N in RequestName]: (input: RequestInput<N>) => RequestOutput[N] | Promise<RequestOutput[N]>;
};

/** Checks one request against the table of allowed windows and inputs. */
export function authorize(name: RequestName, role: WindowRole | null, input: unknown): unknown {
  const rule = REQUESTS[name];
  if (!role || !(rule.roles as readonly WindowRole[]).includes(role)) {
    throw new Error('This window cannot do that.');
  }
  const parsed = rule.input.safeParse(input);
  // Do not echo the input: it may contain the key.
  if (!parsed.success) throw new Error('That input is not valid.');
  return parsed.data;
}

export function registerIpc(roleOf: (id: number) => WindowRole | null, handlers: Handlers): void {
  for (const name of Object.keys(REQUESTS) as RequestName[]) {
    ipcMain.handle(name, (event, input: unknown) => {
      const frame = event.senderFrame;
      if (!frame || frame.parent || !isOwnPage(frame.url)) throw new Error('Unknown sender.');
      const value = authorize(name, roleOf(event.sender.id), input);
      const handler = handlers[name] as (value: unknown) => unknown;
      return handler(value);
    });
  }
}
