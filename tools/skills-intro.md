# Skills

> Written by `node tools/skills.mjs docs` from `tools/skills.json`. Change the data file, not this page.

Claude picks skills by itself. The user never names them. Which skills belong to which kind of task is in `CLAUDE.md`. This page is the full list behind it: {{N}} skills for this project and {{M}} for other technologies, all checked at their source on 29 December 2026.

## How they get installed

Skills arrive in groups, when their phase starts. That keeps the list Claude reads in every session useful.

| Group | What for | Installed in | Skills |
|---|---|---|---|
{{GROUPS}}

```
node tools/skills.mjs status                  what is there, what is missing
node tools/skills.mjs install --phase 1       everything up to that phase
node tools/skills.mjs install --name archify  one skill
```

Rules for Claude:

- Everything on this page may be installed without asking. If a task needs a skill from the group `extra`, install it and carry on.
- Ask first for anything that is **not** on this page, needs an account or a key, or could cost money. Check a new skill with `skill-scanner` before using it.
- A new skill is seen after a new session, or right away by reading its `SKILL.md`.
- Our own skills are in `.claude/skills` too. They know this project and win over any skill from here.

## Skills for this project

{{PROJECT}}

## Plugins and tools

These need more than a folder. When one would really help, tell the user why and give the line to type.

| Name | Use it when | The user types |
|---|---|---|
| `context7` | Current documentation, straight into the session | `/plugin install context7@claude-plugins-official` |
| `chrome-devtools-mcp` | Looking inside the running page: speed, memory, network | `/plugin install chrome-devtools-mcp@claude-plugins-official` |
| `playwright` | Driving a browser when `playwright-cli` is not enough | `/plugin install playwright@claude-plugins-official` |
| `github` | Issues and pull requests, if the `gh` tool is not enough | `/plugin install github@claude-plugins-official` |
| `security-guidance` | Warnings while risky code is being written | `/plugin install security-guidance@claude-plugins-official` |
| `claude-security` | A deep security review in Phase 8 | `/plugin install claude-security@claude-plugins-official` |
| `code-simplifier` | A second helper for tidying code | `/plugin install code-simplifier@claude-plugins-official` |
| `pr-review-toolkit` | Several reviewers for one big change | `/plugin install pr-review-toolkit@claude-plugins-official` |
| `claude-md-management` | Keeping `CLAUDE.md` healthy | `/plugin install claude-md-management@claude-plugins-official` |
| `graphify` | Asking what depends on what, once the project is big | `uv tool install graphifyy`, then `graphify install` |
| `mem-search`, `smart-explore` | Remembering earlier sessions automatically | `npx claude-mem install` |
| `remembering-conversations` | Finding an answer from an old session | `/plugin marketplace add obra/superpowers-marketplace`, then `/plugin install episodic-memory@superpowers-marketplace` |
| `beads` | Tracking very many linked tasks | `npm install -g @beads/bd`, then `bd init`, then `bd setup claude` |
| `token-optimizer` | The usage limit runs out too fast | `/plugin marketplace add alexgreensh/token-optimizer`, then `/plugin install token-optimizer@alexgreensh-token-optimizer` |

## Skills only the user can start

Claude cannot start these. When one would help, install it if needed and tell the user the exact line to type.

| Type | When | From |
|---|---|---|
| `/verify` | A change needs checking in the running app | Built in |
| `/batch` | The same change is needed in many files | Built in |
| `/ship` | A branch is ready to become a pull request | Built in |
| `/doctor` | Claude Code itself is slow or set up wrongly | Built in |
| `/grill-with-docs` | A big idea needs an interview and written decisions | `mattpocock/skills` |
| `/implement` | Working through a written task from start to end | `mattpocock/skills` |
| `/wayfinder` | Lost in a large job, needs a way through | `mattpocock/skills` |
| `/improve-codebase-architecture` | The project is getting hard to change | `mattpocock/skills` |
| `/handoff` | A long session ends with work left | `mattpocock/skills` |
| `/drawio-skill` | A diagram that can be edited by hand | `Agents365-ai/drawio-skill` |

## Skills for other technologies

Not used in this project. Kept so nothing is lost, for example for a later project. **Do not install them here.**

{{OTHER}}

## Looked at and left out

| What | Why |
|---|---|
| Whole other workflows (OpenSpec, Compound Engineering, GSD, gstack) | They replace our phases and would fight with them |
| The library of 1,400 skills from the older kit | Unchecked mass. Everything useful from it is above. |
| LangChain documentation skills, NVIDIA RAG, second versions of NestJS, Prisma, ClickHouse | For technology this project does not use, or worse copies of a skill above |
| A second set of ten 3D skills with the same names as ours | They would overwrite each other. The better version is kept. |
| `design-taste-frontend` | A public check called an older version malware. Ours looked clean, but the user removed it on 29 December 2026. **Do not install it again.** |
| `web-shader-extractor` | Copies effects from other people's sites. Our look is our own. |
| `brand-guidelines`, `slack-gif-creator` | Made for another company or for Slack |
| `threejs-impl-ifc-viewer`, `threejs-xr`, game sound and game rule skills | Building plans, headsets and full games |
