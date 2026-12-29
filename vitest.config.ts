import { defineConfig } from 'vitest/config';

// Three groups: fast ones without anything, those that need the real database (*.db.test.ts),
// and the finished app in a real browser (*.browser.test.ts).
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['{apps,packages,tools,infra}/**/*.test.{ts,tsx}'], exclude: ['**/node_modules/**', '**/*.{db,browser}.test.ts'] } },
      { test: { name: 'database', include: ['{apps,packages,tools,infra}/**/*.db.test.ts'], exclude: ['**/node_modules/**'], globalSetup: 'packages/testkit/src/postgres.ts', testTimeout: 20_000, hookTimeout: 30_000 } },
      { test: { name: 'browser', include: ['apps/web/test/*.browser.test.ts'], globalSetup: ['packages/testkit/src/postgres.ts', 'apps/web/test/build.ts'], testTimeout: 40_000, hookTimeout: 60_000 } },
    ],
  },
});
