import type { LinkApi } from '../../../shared/ipc';

declare global {
  interface Window {
    readonly link: LinkApi;
  }
}

export const link = window.link;
