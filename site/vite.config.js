import { defineConfig } from 'vite';

export default defineConfig({
  // The content policy in public/_headers does not allow data: fonts or inline scripts.
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
