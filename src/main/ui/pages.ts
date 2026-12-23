import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, net, protocol } from 'electron';
import type { WindowRole } from '../../shared/ipc';

const SCHEME = 'link';
const ORIGIN = `${SCHEME}://app`;
const root = join(import.meta.dirname, '../renderer');
const devServer = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];

/** Must run before the app is ready. */
export function registerPageScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** Maps a page URL to a bundled file, or null if it points anywhere else. */
export function resolvePagePath(url: string, folder: string): string | null {
  const { host, pathname } = new URL(url);
  if (host !== 'app') return null;
  const path = normalize(join(folder, decodeURIComponent(pathname)));
  return path.startsWith(folder + sep) ? path : null;
}

export function servePages(): void {
  protocol.handle(SCHEME, (request) => {
    const path = resolvePagePath(request.url, root);
    return path ? net.fetch(pathToFileURL(path).href) : new Response(null, { status: 404 });
  });
}

export function pageUrl(role: WindowRole): string {
  return `${devServer ?? ORIGIN}/${role}.html`;
}

export function isOwnPage(url: string): boolean {
  return url.startsWith(`${ORIGIN}/`) || (!!devServer && url.startsWith(`${devServer}/`));
}
