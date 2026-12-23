// Opens a sample page in Edge with a throwaway profile, and reports what happens in it.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { until } from '../desktop.mjs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

export async function openPage(path) {
  const events = [];
  const server = createServer((request, response) => {
    if (request.method !== 'POST') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(readFileSync('tests/e2e/demo/page.html'));
      return;
    }
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      events.push(JSON.parse(body));
      response.end();
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const profile = mkdtempSync(join(tmpdir(), 'link-edge-'));
  const child = spawn(EDGE, [
    `--user-data-dir=${profile}`,
    ...['--no-first-run', '--no-default-browser-check', '--disable-sync', '--start-maximized'],
    '--force-renderer-accessibility',
    `--app=http://127.0.0.1:${server.address().port}${path}`,
  ]);
  await until('the page', () => events.some((event) => event.open === path), 25_000);
  return {
    events,
    async close() {
      child.kill();
      server.closeAllConnections();
      server.close();
      await new Promise((done) => setTimeout(done, 1200));
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch {
        console.error(`Edge still holds its temporary profile: ${profile}`);
      }
    },
  };
}
