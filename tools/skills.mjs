// Installs and lists Claude Code skills. The data is in tools/skills.json.
// Works on Windows, macOS and Linux. Needs Node 22.20 or newer.
//
//   node tools/skills.mjs status                 what is installed, what is missing
//   node tools/skills.mjs install --phase 1      everything up to and including phase 1
//   node tools/skills.mjs install --group 3d     one group
//   node tools/skills.mjs install --name a,b     single skills
//   node tools/skills.mjs docs                   write SKILLS.md again
//   Add --dry-run to install to only see the commands.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'tools/skills.json'), 'utf8'));
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf('--' + name); return i < 0 ? undefined : args[i + 1]; };
const has = (name) => existsSync(join(root, '.claude/skills', name, 'SKILL.md'));

const safeName = /^[a-z0-9][a-z0-9-]*$/;
const safeSource = /^(https:\/\/github\.com\/[\w.\-/]+|[\w.-]+\/[\w.-]+)$/;
for (const e of [...data.skills, ...data.other]) {
  if (!e.names.every((n) => safeName.test(n)) || !safeSource.test(e.from)) {
    console.error('Refusing to run, unexpected entry in tools/skills.json:', e); process.exit(1);
  }
}

const groupsFor = (phase) => Object.entries(data.groups).filter(([, g]) => g.phase !== null && g.phase <= phase).map(([k]) => k);

function install() {
  let wanted;
  if (flag('name')) {
    const names = flag('name').split(',').map((s) => s.trim());
    wanted = [...data.skills, ...data.other].flatMap((e) => e.names.filter((n) => names.includes(n)).map((n) => [n, e.from]));
    const unknown = names.filter((n) => !wanted.some(([w]) => w === n));
    if (unknown.length) { console.error('Not in tools/skills.json:', unknown.join(', ')); process.exit(1); }
  } else {
    const groups = flag('group') ? flag('group').split(',') : flag('phase') !== undefined ? groupsFor(Number(flag('phase'))) : [];
    const bad = groups.filter((g) => !data.groups[g]);
    if (!groups.length || bad.length) { console.error('Use --phase N, --name NAME or --group with one of:', Object.keys(data.groups).join(', ')); process.exit(1); }
    wanted = data.skills.filter((e) => groups.includes(e.group)).flatMap((e) => e.names.map((n) => [n, e.from]));
  }
  const missing = wanted.filter(([n]) => !has(n));
  console.log(`${wanted.length} wanted, ${wanted.length - missing.length} already there, ${missing.length} to install.`);
  const bySource = new Map();
  for (const [n, from] of missing) bySource.set(from, [...(bySource.get(from) ?? []), n]);
  for (const [from, names] of bySource) {
    const link = from.startsWith('https://') && names.length === 1 && from.endsWith('/' + names[0]);
    const cmd = ['npx', '-y', 'skills@latest', 'add', from, ...(link ? [] : names.flatMap((n) => ['--skill', n])), '-a', 'claude-code', '--copy', '-y'];
    console.log('\n> ' + cmd.join(' '));
    // Names and sources were checked above, so joining them for the shell is safe. Windows needs a shell for npx.
    if (!args.includes('--dry-run')) spawnSync(cmd.join(' '), { cwd: root, stdio: 'inherit', shell: true });
  }
  if (args.includes('--dry-run')) return;
  const failed = missing.filter(([n]) => !has(n));
  if (failed.length) {
    console.log('\nNOT INSTALLED:'); for (const [n, from] of failed) console.log(`  ${n}  (${from})`);
    console.log('See what the source offers now with: npx -y skills@latest add SOURCE --list');
    process.exitCode = 1;
  } else console.log('\nAll there. Start a new Claude Code session so it sees them.');
}

function status() {
  for (const [g, info] of Object.entries(data.groups)) {
    const names = data.skills.filter((e) => e.group === g).flatMap((e) => e.names);
    const miss = names.filter((n) => !has(n));
    console.log(`${g.padEnd(7)} ${String(names.length - miss.length).padStart(3)} of ${String(names.length).padStart(3)}  ${info.about}`);
  }
}

function docs() {
  const row = (e, group) => `| ${e.names.map((n) => '`' + n + '`').join(', ')} | ${e.use} | ${group ? e.group + ' | ' : ''}\`${e.from}\` |`;
  const lists = (entries, group) => [...new Set(entries.map((e) => e.list))].map((l) =>
    `### ${l}\n\n| Skill | Use it when | ${group ? 'Group | ' : ''}From |\n|---|---|---|${group ? '---|' : ''}\n` + entries.filter((e) => e.list === l).map((e) => row(e, group)).join('\n')).join('\n\n');
  const count = (a) => a.reduce((s, e) => s + e.names.length, 0);
  const text = readFileSync(join(root, 'tools/skills-intro.md'), 'utf8')
    .replace('{{GROUPS}}', Object.entries(data.groups).map(([g, i]) => `| \`${g}\` | ${i.about} | ${i.phase === null ? 'when needed' : 'phase ' + i.phase} | ${count(data.skills.filter((e) => e.group === g))} |`).join('\n'))
    .replace('{{PROJECT}}', lists(data.skills, true)).replace('{{OTHER}}', lists(data.other, false))
    .replaceAll('{{N}}', String(count(data.skills))).replaceAll('{{M}}', String(count(data.other)));
  writeFileSync(join(root, 'SKILLS.md'), text);
  console.log('SKILLS.md written.');
}

({ install, status, docs }[args[0]] ?? (() => console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))))();
