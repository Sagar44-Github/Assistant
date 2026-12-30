// Everything that must be right before a commit. The parts do not depend on each other, so they run side by side.
//   pnpm check
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bin = (pkg: string, file: string) => fileURLToPath(new URL(`../node_modules/${pkg}/${file}`, import.meta.url));
const tsc = bin('typescript', 'bin/tsc');
const parts: [string, string[]][] = [
  ['lint', [bin('eslint', 'bin/eslint.js'), '.', '--max-warnings', '0']],
  ['types, server', [tsc, '-p', 'tsconfig.json']],
  ['types, interface', [tsc, '-p', 'packages/ui']],
  ['types, web', [tsc, '-p', 'apps/web']],
  ['types, service worker', [tsc, '-p', 'apps/web/tsconfig.sw.json']],
  ['types, landing page', [tsc, '-p', 'apps/landing']],
  ['tests', [bin('vitest', 'vitest.mjs'), 'run', '--project', 'unit', '--project', 'database']],
  ['app in a browser', [bin('vitest', 'vitest.mjs'), 'run', '--project', 'browser']],
];
const results = await Promise.all(parts.map(([name, args]) => new Promise<boolean>((done) => {
  const start = Date.now(), out: Buffer[] = [], p = spawn(process.execPath, args, { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, FORCE_COLOR: '0' } });
  for (const s of [p.stdout, p.stderr]) s.on('data', (d: Buffer) => out.push(d));
  p.on('exit', (code) => {
    console.log(`${code === 0 ? 'ok    ' : 'FAILED'} ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
    if (code !== 0) console.log(Buffer.concat(out).toString());
    if (code !== 0 && process.env['GITHUB_ACTIONS']) console.log(`::error title=${name.replaceAll(',', '%2C')}::${Buffer.concat(out).toString().trim().slice(-1500).replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`); // GitHub shows it next to the run
    done(code === 0);
  });
})));
process.exit(results.every(Boolean) ? 0 : 1);
