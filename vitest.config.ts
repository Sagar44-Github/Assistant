import { defineConfig } from 'vitest/config';

// Two groups: fast ones without anything, and those that need the real database (*.db.test.ts).
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['{apps,packages,tools,infra}/**/*.test.{ts,tsx}'], exclude: ['**/node_modules/**', '**/*.db.test.ts'] } },
      { test: { name: 'database', include: ['{apps,packages,tools,infra}/**/*.db.test.ts'], exclude: ['**/node_modules/**'], globalSetup: 'packages/testkit/src/postgres.ts', testTimeout: 20_000, hookTimeout: 30_000 } },
    ],
  },
});
