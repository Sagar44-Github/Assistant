// docs/design/tokens.json is the only source for colors, sizes and times. This writes them down for CSS and for code.
//   node packages/ui/scripts/tokens.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
type Sizes = Record<string, { px: number; line: number }>;

export function build() {
  const t = JSON.parse(readFileSync(at('../../../docs/design/tokens.json'), 'utf8')), rem = (px: number) => `${px / 16}rem`;
  const vars = [
    ...Object.entries<{ value: string }>(t.color).map(([k, c]) => [k, c.value]),
    ['font', t.font.family], ...Object.entries<number>(t.font.weight).map(([k, v]) => [`weight-${k}`, v]),
    ...Object.entries(t.font.size as Sizes).flatMap(([k, s]) => [[`text-${k}`, `${rem(s.px)}/${s.line} var(--font)`]]),
    ['pad', `${t.space.page.phone}px`], ['row-gap', `${t.space['row-gap']}px`], ['group-gap', `${t.space['group-gap']}px`],
    ['touch', `${t.size.touch}px`], ['row', `${t.size.row}px`], ['task-row', `${t.size['task-row']}px`], ['bar', `${t.size.bar}px`], ['column', `${t.size['words-column']['from-600']}px`],
    ['radius', `${t.radius.control}px`], ['radius-sheet', `${t.radius.sheet}px`], ['out', t.motion.ease.out],
    ...Object.entries<number>(t.motion.ms).map(([k, v]) => [`ms-${k}`, `${v}ms`]),
  ];
  const note = 'Made by packages/ui/scripts/tokens.ts from docs/design/tokens.json. Do not change it here.';
  return {
    'tokens.css': `/* ${note} */\n:root {\n${vars.map(([k, v]) => `  --${k}: ${v};`).join('\n')}\n}\n@media (min-width: 1000px) { :root { --pad: ${t.space.page['from-1000']}px; --column: ${t.size['words-column']['from-1000']}px; } }\n`,
    'tokens.ts': `// ${note}\nexport const color = ${JSON.stringify(Object.fromEntries(Object.entries<{ value: string }>(t.color).map(([k, c]) => [k, c.value])), null, 2)} as const;\nexport const ms = ${JSON.stringify(t.motion.ms, null, 2)} as const;\n`,
  };
}
export const file = (name: string) => at(`../src/${name}`);
if (import.meta.main) for (const [name, text] of Object.entries(build())) writeFileSync(file(name), text);
