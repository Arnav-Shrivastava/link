import { contextBridge } from 'electron';

// The complete renderer API. Add narrow, named methods here; never expose ipcRenderer.
const api = { apiVersion: 1 } as const;

export type LinkApi = typeof api;

contextBridge.exposeInMainWorld('link', api);
