import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

const PRODUCTION_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// The dev server needs inline scripts and a websocket for hot reload, so the strict
// policy is added to built pages only. The smoke test checks that it is present.
function strictCsp(): Plugin {
  return {
    name: 'link-strict-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: PRODUCTION_CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  main: {},
  // Sandboxed preload scripts must be CommonJS and self-contained.
  preload: {
    build: {
      externalizeDeps: false,
      rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    plugins: [react(), tailwindcss(), strictCsp()],
    build: {
      // The content policy blocks data: fonts, so never inline assets.
      assetsInlineLimit: 0,
      rolldownOptions: {
        // An object, not an array: electron-vite merges arrays with its own empty default.
        input: Object.fromEntries(
          ['pill', 'settings', 'overlay'].map((page) => [
            page,
            resolve('src/renderer', `${page}.html`),
          ]),
        ),
      },
    },
  },
});
