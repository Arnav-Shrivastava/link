import { defineConfig } from 'vitest/config';

// Talks to real services. Not part of the normal checks, which must work offline.
export default defineConfig({
  test: { include: ['tests/live/**/*.test.ts'], testTimeout: 40_000 },
});
