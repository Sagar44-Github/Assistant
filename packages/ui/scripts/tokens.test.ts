import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { build, file } from './tokens.ts';

it('CSS and code have the same colors, sizes and times as the design system', () => {
  for (const [name, text] of Object.entries(build())) expect(readFileSync(file(name), 'utf8').replaceAll('\r\n', '\n'), `${name} is old: run "node packages/ui/scripts/tokens.ts"`).toBe(text);
});
