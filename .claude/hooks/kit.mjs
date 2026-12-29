// The project's own checks, run by Claude Code (see .claude/settings.json).
//   session  at the start: current phase and missing skills
//   prompt   with every message: a short reminder to use the skills table
//   before   before an edit or command: protects fixtures and keys
//   after    after an edit: finds broken planner purity and pasted keys
// A mistake in here must never stop the work, so any error ends quietly.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const say = (event, fields) => console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: event, ...fields } }));

try {
  const mode = process.argv[2];
  const phase = Number(/\*\*Current phase: (\d+)\*\*/.exec(read('docs/progress.md'))?.[1] ?? 0);

  if (mode === 'session') {
    const { groups, skills } = JSON.parse(read('tools/skills.json'));
    const due = skills.filter((s) => groups[s.group].phase !== null && groups[s.group].phase <= phase).flatMap((s) => s.names);
    const missing = due.filter((n) => !existsSync(join(root, '.claude/skills', n, 'SKILL.md')));
    let text = `Current phase: ${phase}. The plan is in docs/phases/phase-${phase}-*.md.`;
    if (missing.length) text += ` ${missing.length} of ${due.length} skills for this phase are not installed. Before the first real task, tell the user in one line and run: node tools/skills.mjs install --phase ${phase}`;
    say('SessionStart', { additionalContext: text });
  }

  if (mode === 'prompt') {
    say('UserPromptSubmit', { additionalContext: `Phase ${phase}. If this is a real task: match it to every fitting row of the skills table in CLAUDE.md, our own skills first, and add fitting ones from SKILLS.md. For a question or a tiny fix, just answer or do it.` });
  }

  if (mode === 'before' || mode === 'after') {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const file = input.tool_input?.file_path ? relative(root, input.tool_input.file_path).replaceAll('\\', '/') : '';
    const command = input.tool_input?.command ?? '';
    const fixture = /packages\/planner\/test\/fixtures\/[\w-]+\.json/;

    if (mode === 'before') {
      const changesFixture = (fixture.test(file) && existsSync(join(root, file)))
        || (fixture.test(command.replaceAll('\\', '/')) && /\b(rm|mv|cp|sed -i|del|Remove-Item|Set-Content|Out-File|Move-Item|Copy-Item)\b|>/.test(command));
      if (changesFixture) {
        say('PreToolUse', { permissionDecision: 'ask', permissionDecisionReason: 'This changes an existing planner fixture. Its expected result comes from docs/07-planner-spec.md and must not be bent to make a test pass. Only say yes if the rule itself was changed on purpose.' });
      } else if (/git\s+push\b.*(\s-f\b|--force)/.test(command)) {
        say('PreToolUse', { permissionDecision: 'deny', permissionDecisionReason: 'Force push can destroy history. Find another way, or let the user run it.' });
      }
    }

    if (mode === 'after' && file && existsSync(join(root, file))) {
      const text = read(file);
      const found = [];
      if (/^packages\/planner\/src\/.*\.ts$/.test(file)) {
        const bad = /\bDate\.now\b|\bnew Date\b|\bMath\.random\b|\bfetch\(|\bprocess\.|\bfrom ['"](node:|fs|@app\/db|drizzle|pg)/.exec(text);
        if (bad) found.push(`packages/planner must stay pure, but this file uses "${bad[0].trim()}". Pass the value in from the caller.`);
      }
      const key = /\b(gsk_[A-Za-z0-9]{20,}|AIza[\w-]{30,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|sb_secret_[\w-]{10,})|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?:\/\/[^:\s'"]+:(?!postgres@|password@|\[|\$|<)[^@\s'"]{6,}@(?!localhost|127\.0\.0\.1)/.exec(text);
      if (key && !/(^|\/)\.env(\.local)?$/.test(file)) found.push('This file seems to contain a real key or database password. Move it to .env, and tell the user to replace that key.');
      if (found.length) console.log(JSON.stringify({ decision: 'block', reason: found.join('\n') }));
    }
  }
} catch { /* stay out of the way */ }
