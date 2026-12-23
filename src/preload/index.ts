import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

// Fixed lists: a renderer can only name these channels, and the main process checks again
// that the calling window is allowed to use the one it picked and that its input is valid.
const REQUEST_NAMES = new Set([
  'task:submit',
  'task:decide',
  'task:stop',
  'task:escape',
  'task:resume',
  'task:next',
  'task:get',
  'pill:height',
  'pill:focus',
  'pill:hide',
  'pill:settings',
  'speech:transcribe',
  'settings:get',
  'settings:update',
  'settings:finish',
  'key:save',
  'key:delete',
  'activity:get',
  'activity:clear',
  'assistant:get',
  'chat:send',
  'chat:clear',
  'memory:save',
  'memory:delete',
  'memory:clear',
  'memory:export',
  'plan:task',
  'plan:toggle',
  'plan:note',
  'plan:remind',
  'plan:snooze',
  'plan:timer',
  'plan:remove',
  'plan:brief',
  'files:add',
  'files:remove',
  'files:undo',
  'study:import',
  'study:cancel',
  'study:cards',
  'study:review',
  'study:plan',
  'study:delete',
  'service:connect',
  'service:reconnect',
  'service:disconnect',
  'project:add',
  'project:remove',
  'project:approve',
  'project:revoke',
  'routine:save',
  'routine:delete',
  'routine:run',
  'extension:add',
  'extension:remove',
  'extension:turn',
  'extension:allow',
  'speech:speaking',
  'source:open',
  'speech:install',
  'speech:remove',
  'permissions:get',
  'permissions:open',
]);
const EVENT_NAMES = new Set(['task', 'settings', 'overlay', 'shown', 'assistant', 'page', 'quiet']);

contextBridge.exposeInMainWorld('link', {
  request(name: string, input?: unknown): Promise<unknown> {
    if (!REQUEST_NAMES.has(name)) return Promise.reject(new Error('Unknown request'));
    return ipcRenderer.invoke(name, input);
  },
  on(name: string, listener: (value: unknown) => void): () => void {
    if (!EVENT_NAMES.has(name)) throw new Error('Unknown event');
    const handler = (_event: IpcRendererEvent, value: unknown) => {
      listener(value);
    };
    ipcRenderer.on(`push:${name}`, handler);
    return () => {
      ipcRenderer.removeListener(`push:${name}`, handler);
    };
  },
});
