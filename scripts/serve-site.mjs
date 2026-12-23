// Serves site/dist with the headers from _headers, as Cloudflare Pages will. Usage: node serve-site.mjs [port]
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = normalize('site/dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
};
const rules = readFileSync(join(root, '_headers'), 'utf8')
  .split(/\r?\n(?=\/)/)
  .map((block) => {
    const [path, ...lines] = block.trim().split(/\r?\n/);
    return {
      path,
      headers: lines.map((line) =>
        line
          .trim()
          .split(/:\s*(.*)/s)
          .slice(0, 2),
      ),
    };
  });

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const path = normalize(join(root, pathname === '/' ? 'index.html' : pathname));
  if (!path.startsWith(root + sep) || !existsSync(path)) return response.writeHead(404).end();
  for (const { path: pattern, headers } of rules) {
    if (!pathname.startsWith(pattern.replace('*', ''))) continue;
    for (const [name, value] of headers) response.setHeader(name, value);
  }
  const type = TYPES[extname(path)] ?? 'application/octet-stream';
  response.setHeader('content-type', type);
  const body = readFileSync(path);
  if (!/^(text|image\/svg)/.test(type)) return response.end(body);
  response.setHeader('content-encoding', 'gzip');
  return response.end(gzipSync(body));
}).listen(Number(process.argv[2] ?? 4180), '127.0.0.1');
