import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 12_000,
    hookTimeout: 25_000,
    teardownTimeout: 3000,
    include: [`tests/helper/${process.platform === 'win32' ? 'windows' : 'macos'}.test.ts`],
  },
});
