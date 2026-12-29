import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The browser test looks at the finished app, not at the version for building it. */
export default function build() {
  const cwd = fileURLToPath(new URL('..', import.meta.url)), r = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { cwd, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } });
  if (r.status !== 0) throw new Error(`The web app cannot be built.\n${r.stdout}${r.stderr}`);
}
