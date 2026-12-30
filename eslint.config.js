import hooks from 'eslint-plugin-react-hooks';
import ts from 'typescript-eslint';

const never = (files, patterns, ignores = []) => ({ files, ignores, rules: { 'no-restricted-imports': ['error', { patterns: patterns.map(([group, message]) => ({ group, message })) }] } });
const database = [['pg', 'drizzle-orm', 'drizzle-orm/*'], 'Go through @app/db. It sets the user for every query.'];
const apart = 'http and jobs never import each other. main.ts connects them.';

export default ts.config(
  { ignores: ['**/node_modules/', '**/dist/', 'apps/web/public/', '.cache/', '.claude/', 'archive/', 'design-lab/', 'storybook-static/', 'packages/ui/stage/**/*.js', 'packages/db/migrations/', 'tools/skills.mjs'] },
  ...ts.configs.recommended,
  { files: ['**/*.{ts,tsx}'], languageOptions: { parserOptions: { projectService: { allowDefaultProject: ['apps/web/src/sw.ts'] } } }, rules: {
    '@typescript-eslint/no-floating-promises': 'error', // a forgotten "await" loses errors without a sound
    '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false, arguments: false } }],
    '@typescript-eslint/no-non-null-assertion': 'off',
    eqeqeq: ['error', 'always', { null: 'ignore' }],
    'no-console': ['error', { allow: ['error'] }],
  } },
  { files: ['tools/**', 'packages/db/src/cli.ts', 'infra/**', '**/scripts/**'], rules: { 'no-console': 'off' } },
  { files: ['**/*.tsx', 'apps/web/**/*.ts'], ...hooks.configs.flat.recommended },

  // The rules of the house, so nobody has to remember them
  never(['packages/**', 'apps/**'], [database], ['packages/db/**', 'packages/testkit/**', '**/*.test.ts']),
  never(['apps/server/src/http/**'], [database, [['**/jobs/**'], apart]]),
  never(['apps/server/src/jobs/**'], [database, [['**/http/**'], apart]]),
  never(['packages/planner/src/**'], [[['node:*', 'fs', 'pg', 'drizzle*', '@app/*', '!@app/domain'], 'The planner is pure: no database, network, clock or randomness. Pass the value in.']], ['**/*.test.ts']),
  { files: ['packages/planner/src/**'], ignores: ['**/*.test.ts'], rules: { 'no-restricted-globals': ['error', 'Date', 'fetch', 'process', 'performance', 'crypto', 'setTimeout'], 'no-restricted-properties': ['error', { object: 'Math', property: 'random' }] } },
  never(['packages/reader/src/**'], [[['node:*', '@app/*', '!@app/domain'], 'The reader is pure: words in, structure out. No browser, no network, no clock.']], ['**/*.test.ts']),
  never(['apps/web/src/**', 'packages/ui/src/**'], [[['@app/*', '!@app/domain', '!@app/reader', '!@app/ui', '!@app/ui/*', 'node:*', 'pg', 'drizzle-orm'], 'This runs in the browser.']], ['**/*.test.*']),
);
