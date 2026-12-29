# Skills

> Written by `node tools/skills.mjs docs` from `tools/skills.json`. Change the data file, not this page.

Claude picks skills by itself. The user never names them. Which skills belong to which kind of task is in `CLAUDE.md`. This page is the full list behind it: 255 skills for this project and 58 for other technologies, all checked at their source on 29 December 2026.

## How they get installed

Skills arrive in groups, when their phase starts. That keeps the list Claude reads in every session useful.

| Group | What for | Installed in | Skills |
|---|---|---|---|
| `start` | Planning, tests, bugs, Git, docs: used in every phase | phase 0 | 44 |
| `design` | Look, layout, text, motion, artwork | phase 0 | 32 |
| `3d` | 3D scenes, effects, shaders, 3D speed | phase 0 | 48 |
| `web` | React, PWA, browser tests, app speed | phase 1 | 13 |
| `server` | Fastify, database, security basics, deploy | phase 1 | 30 |
| `ai` | Prompts, tools, measuring the AI | phase 6 | 7 |
| `safety` | Deep security, cleanup, full audits | phase 8 | 8 |
| `extra` | Useful sometimes. Installed when a task needs one. | when needed | 73 |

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

### General coding

| Skill | Use it when | Group | From |
|---|---|---|---|
| `ponytail` | Before writing any code, to keep the solution small | start | `DietrichGebert/ponytail` |
| `find-docs` | Before using a library's API | start | `upstash/context7` |
| `verification-before-completion` | Before saying something is done | start | `obra/superpowers` |
| `incremental-implementation` | A change touches several files | start | `addyosmani/agent-skills` |
| `karpathy-guidelines` | The task is unclear or easy to over-build | start | `multica-ai/andrej-karpathy-skills` |
| `context-engineering` | Answers get worse in a long session | start | `addyosmani/agent-skills` |
| `reducing-entropy` | The code keeps growing without getting better | extra | `softaworks/agent-toolkit` |
| `caveman` | The user asks for very short replies | extra | `JuliusBrussee/caveman` |

### Ideas and planning

| Skill | Use it when | Group | From |
|---|---|---|---|
| `brainstorming` | Starting a feature with more than one possible design | start | `obra/superpowers` |
| `writing-plans` | The work needs several steps | start | `obra/superpowers` |
| `executing-plans` | Working through a plan that is already agreed | start | `obra/superpowers` |
| `grilling` | A plan needs hard questions before building | start | `mattpocock/skills` |
| `requirements-clarity` | A wish is too vague to build | start | `softaworks/agent-toolkit` |
| `prototype` | Testing an idea with throwaway code first | start | `mattpocock/skills` |
| `domain-modeling` | Naming the main things in the app and how they relate | start | `mattpocock/skills` |
| `idea-refine` | An idea is still vague | start | `addyosmani/agent-skills` |
| `spec-driven-development` | A written specification is wanted first | extra | `addyosmani/agent-skills` |
| `create-prd`, `user-stories` | Changing the product requirements | extra | `phuryn/pm-skills` |
| `pre-mortem` | Finding what could go wrong before a risky phase | start | `phuryn/pm-skills` |
| `project-analysis` | Getting an overview of the whole project | extra | `britt/agent-skills` |

### Research

| Skill | Use it when | Group | From |
|---|---|---|---|
| `research` | A technical question needs a reliable answer | start | `mattpocock/skills` |
| `source-driven-development` | A mistake would be costly, such as sign-in or push | start | `addyosmani/agent-skills` |
| `last30days` | Finding what developers say about a tool now | extra | `mvanhorn/last30days-skill` |
| `competitor-analysis` | Checking that our design or feature is really different | extra | `phuryn/pm-skills` |
| `repomix-explorer` | Studying how another open-source project works | extra | `yamadashy/repomix` |
| `firecrawl` | Reading many web pages (needs an account) | extra | `firecrawl/cli` |
| `tavily-research` | Deep web comparison (needs a key) | extra | `tavily-ai/skills` |

### Look and feel

| Skill | Use it when | Group | From |
|---|---|---|---|
| `frontend-design` | Designing any new screen or giving one a new look | design | `anthropics/skills` |
| `impeccable` | Finding and fixing UX and visual problems | design | `pbakaus/impeccable` |
| `ui-ux-pro-max` | Choosing styles, palettes and fonts from many examples | design | `nextlevelbuilder/ui-ux-pro-max-skill` |
| `design-system-starter` | Writing the design system and its tokens | design | `softaworks/agent-toolkit` |
| `theme-factory` | Trying whole colour and font themes quickly | design | `anthropics/skills` |
| `better-ui` | Buttons, panels and surfaces look slightly wrong | design | `jakubkrehel/skills` |
| `better-layout` | Spacing, alignment or responsive layout is weak | design | `jakubkrehel/skills` |
| `better-typography` | Text sizes, spacing or wrapping need work | design | `jakubkrehel/skills` |
| `better-colors` | Building a palette or fixing contrast | design | `jakubkrehel/skills` |
| `better-writing` | Labels, reminders, errors and empty states are unclear | design | `jakubkrehel/skills` |
| `emil-design-eng` | Menus, sheets and buttons should feel polished | design | `emilkowalski/skills` |
| `mobile-native` | The PWA should feel like a real phone app | design | `emilkowalski/skills` |
| `interface-design` | Dense screens such as Week or the review cards | design | `Dammyjay93/interface-design` |
| `break-ui` | Testing a screen with long, missing or extreme data | design | `emilkowalski/skills` |
| `web-design-guidelines` | Final check of forms, focus and touch targets | design | `vercel-labs/agent-skills` |
| `accessibility` | Final check that everyone can use the screen | design | `addyosmani/web-quality-skills` |
| `figma-design-to-code` | Building from a Figma file (needs Figma's MCP server) | extra | `figma/mcp-server-guide` |
| `apple-design` | Only if the user asks for an Apple-like feel. Our look is our own. | extra | `emilkowalski/skills` |

### Icons and artwork

| Skill | Use it when | Group | From |
|---|---|---|---|
| `canvas-design` | Drawing icon sheets, the logo and still graphics | design | `anthropics/skills` |
| `algorithmic-art` | Patterns and textures made by code | design | `anthropics/skills` |
| `dotlottie-web` | Small Lottie icon animations | extra | `LottieFiles/dotlottie-web` |

### 3D in React

| Skill | Use it when | Group | From |
|---|---|---|---|
| `threejs-impl-react-three-fiber` | Any 3D scene inside React | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-impl` |
| `threejs-impl-drei` | Ready-made helpers for React Three Fiber | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-impl` |
| `threejs-react-three-fiber` | A second view on React and 3D when the first is not enough | 3d | `CloudAI-X/threejs-skills` |
| `threejs-r3f` | Fixing a React Three Fiber scene, or setting up WebGPU | 3d | `cesartevisual/threejs-skills` |
| `threejs-html` | Real HTML text on top of or inside a 3D scene | 3d | `cesartevisual/threejs-skills` |
| `threejs-labels` | Real HTML text on top of or inside a 3D scene | 3d | `CloudAI-X/threejs-skills` |
| `threejs-accessibility` | Making 3D usable without seeing it, and with reduced motion | 3d | `cesartevisual/threejs-skills` |

### 3D scenes

| Skill | Use it when | Group | From |
|---|---|---|---|
| `threejs-aaa-graphics-builder` | Making a 3D scene look premium: light, materials, sky, bloom | 3d | `majidmanzarpour/threejs-game-skills` |
| `threejs-aaa-vfx-builder` | Bursts, energy, shields, trails and other effects | 3d | `majidmanzarpour/threejs-game-skills` |
| `threejs-game-ui-designer` | Interface parts that live in a 3D world | 3d | `majidmanzarpour/threejs-game-skills` |
| `threejs-fundamentals`, `threejs-geometry`, `threejs-materials`, `threejs-lighting`, `threejs-textures` | Building a scene: shapes, surfaces, light | 3d | `CloudAI-X/threejs-skills` |
| `threejs-shaders`, `threejs-postprocessing` | Own shaders, bloom, depth of field, grain | 3d | `CloudAI-X/threejs-skills` |
| `threejs-animation`, `threejs-interaction`, `threejs-physics` | Moving, touching and throwing things in 3D | 3d | `CloudAI-X/threejs-skills` |
| `threejs-loaders`, `threejs-asset-pipeline`, `threejs-exporters` | Loading and shrinking 3D models | 3d | `CloudAI-X/threejs-skills` |
| `threejs-particles` | Particles, point clouds and big repeated sets | 3d | `cesartevisual/threejs-skills` |
| `threejs-impl-post-processing`, `threejs-impl-physics`, `threejs-impl-shadows`, `threejs-impl-lighting`, `threejs-impl-animation`, `threejs-impl-webgpu` | Exact, version-aware rules for that part of three.js | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-impl` |
| `threejs-core-renderer`, `threejs-core-scene-graph`, `threejs-core-raycaster`, `threejs-core-math` | Renderer settings, scene structure, picking, vectors | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-core` |
| `threejs-syntax-shaders`, `threejs-syntax-materials`, `threejs-syntax-loaders`, `threejs-syntax-geometries`, `threejs-syntax-controls` | Checking the exact syntax before writing it | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-syntax` |
| `threejs-agents-model-optimizer`, `threejs-agents-scene-builder` | Shrinking a model, or planning a scene step by step | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-agents` |
| `threejs-webgpu` | Trying the WebGPU renderer | extra | `cesartevisual/threejs-skills` |
| `threejs-audio` | Sound inside a 3D scene | extra | `CloudAI-X/threejs-skills` |
| `threejs-impl-audio` | Sound inside a 3D scene | extra | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-impl` |
| `threejs-webxr` | AR or VR | extra | `CloudAI-X/threejs-skills` |
| `threejs-3d-generator` | Making models with an AI service (needs a key, may cost money) | extra | `majidmanzarpour/threejs-game-skills` |
| `spline-interactive`, `blender-web-pipeline` | Using a Spline scene or a Blender model | extra | `freshtechbro/claudedesignskills` |
| `threejs-scene`, `exploded-view`, `scroll-film`, `site-check` | Showing an object's parts, or a film-like scroll | extra | `Moh4696/open-3d-skills` |
| `build-threejs-scroll-worlds` | A 3D story that moves as the page scrolls, such as the first-run guide | 3d | `MengTo/Skills` |
| `threejs-product-viewer` | A 3D object the user can turn around | extra | `cesartevisual/threejs-skills` |

### 3D problems and speed

| Skill | Use it when | Group | From |
|---|---|---|---|
| `threejs-performance` | A 3D scene is slow or heats the phone | 3d | `CloudAI-X/threejs-skills` |
| `threejs-errors-performance`, `threejs-errors-rendering` | A 3D scene is slow, black or looks wrong | 3d | `https://github.com/OpenAEC-Foundation/Three.js-Claude-Skill-Package/tree/master/skills/source/threejs-errors` |
| `threejs-debugging` | Black canvas, missing meshes, wrong colours, lost context | 3d | `cesartevisual/threejs-skills` |
| `threejs-debug-profiler` | Measuring draw calls, triangles and memory | 3d | `majidmanzarpour/threejs-game-skills` |
| `threejs-testing` | Testing 3D code | 3d | `cesartevisual/threejs-skills` |

### Motion

| Skill | Use it when | Group | From |
|---|---|---|---|
| `better-motion` | Deciding what should move, and how fast | design | `jakubkrehel/skills` |
| `motion-design` | Keeping one motion style across the app | design | `LottieFiles/motion-design-skill` |
| `gsap-core`, `gsap-timeline`, `gsap-react`, `gsap-frameworks` | Long or choreographed animations | design | `greensock/gsap-skills` |
| `gsap-plugins`, `gsap-utils`, `gsap-scrolltrigger`, `gsap-performance` | Text reveals, morphing, scroll effects, smoothness | design | `greensock/gsap-skills` |
| `choreograph` | Several things animate together, such as a replan | design | `emilkowalski/skills` |
| `gestures` | Dragging, swiping and bottom sheets | design | `emilkowalski/skills` |
| `improve-animations` | Existing animation is slow or looks bad | design | `emilkowalski/skills` |
| `vercel-react-view-transitions` | Smooth changes between screens | design | `vercel-labs/agent-skills` |
| `lenis` | Smooth scrolling | extra | `darkroomengineering/lenis` |
| `cinematic-scroll`, `scroll-audit` | A cinematic scroll page, or checking one | extra | `MustBeSimo/web-design-studio` |

### Frontend code

| Skill | Use it when | Group | From |
|---|---|---|---|
| `modern-web-guidance` | Any HTML, CSS, service worker or browser feature | web | `GoogleChrome/modern-web-guidance` |
| `vercel-react-best-practices` | Any React code. Ignore the Next.js-only rules. | web | `vercel-labs/agent-skills` |
| `react-useeffect` | Before writing a useEffect | web | `softaworks/agent-toolkit` |
| `react-dev` | Typed React components, events and refs | web | `softaworks/agent-toolkit` |
| `vercel-composition-patterns` | A React component has too many props | web | `vercel-labs/agent-skills` |
| `tailwind-design-system` | Connecting the design tokens to Tailwind | web | `wshobson/agents` |
| `fix-layout-shift` | Things jump while the screen loads | web | `emilkowalski/skills` |
| `best-practices` | Safe web defaults and browser support | web | `addyosmani/web-quality-skills` |
| `shadcn` | Copying a single accessible component as a start, then restyling it fully | extra | `shadcn-ui/ui` |
| `react-router` | The app uses TanStack Router | extra | `https://github.com/TanStack/router/tree/main/packages/react-router/skills/react-router` |

### Server and API

| Skill | Use it when | Group | From |
|---|---|---|---|
| `fastify-best-practices` | Any Fastify route, plugin or hook | server | `mcollina/skills` |
| `node` | Node.js behaviour, streams, shutdown | server | `mcollina/skills` |
| `api-and-interface-design` | Designing an endpoint or the contract between two modules | server | `addyosmani/agent-skills` |
| `codebase-design` | Splitting a large file or module | server | `mattpocock/skills` |
| `architecture-patterns` | Deciding where backend code belongs | server | `wshobson/agents` |
| `error-handling-patterns` | Errors are unclear or not handled | server | `wshobson/agents` |
| `observability-and-instrumentation` | Logs, health page and alerts | server | `addyosmani/agent-skills` |
| `openapi-to-typescript` | Making client types from the API description | server | `softaworks/agent-toolkit` |
| `system-design` | A big structural question | extra | `anthropics/knowledge-work-plugins` |
| `microservices-patterns` | Only if someone suggests splitting the server | extra | `wshobson/agents` |

### Database

| Skill | Use it when | Group | From |
|---|---|---|---|
| `supabase-postgres-best-practices` | Any table, index, policy or query | server | `supabase/agent-skills` |
| `supabase` | Supabase settings, storage, cron | server | `supabase/agent-skills` |
| `database-schema-designer` | Designing new tables | server | `softaworks/agent-toolkit` |
| `postgres` | Changing a live table safely | server | `timescale/pg-aiguide` |
| `pgvector-semantic-search` | Search by meaning (later) | extra | `timescale/pg-aiguide` |

### AI features

| Skill | Use it when | Group | From |
|---|---|---|---|
| `tool-design` | The AI calls the wrong tool | ai | `https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/tree/main/skills/tool-design` |
| `context-optimization` | Prompts are too long for the free limit | ai | `https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering/tree/main/skills/context-optimization` |
| `error-discovery`, `write-judge-prompt`, `validate-evaluator` | Measuring how often the AI is wrong | ai | `ai-evals-course/evals-skills` |
| `ai-sdk` | Chat streaming patterns in TypeScript | ai | `vercel/ai` |
| `evaluate-rag` | Checking answers built from the user's notes | extra | `ai-evals-course/evals-skills` |
| `mcp-builder` | Letting Claude use the app's data through MCP (later) | extra | `anthropics/skills` |
| `transformers-js` | Running a small AI model on the phone itself | extra | `huggingface/skills` |
| `langfuse` | Tracking AI errors (needs an account) | extra | `langfuse/skills` |

### Testing

| Skill | Use it when | Group | From |
|---|---|---|---|
| `test-driven-development` | New logic and every bug fix | start | `obra/superpowers` |
| `vitest` | Unit tests with Vitest | server | `antfu/skills` |
| `property-based-testing` | Planner, undo and date rules, with many random inputs | server | `trailofbits/skills` |
| `mutation-testing` | Checking that the tests really catch bugs | server | `trailofbits/skills` |
| `playwright-cli` | Testing the app in a real browser | web | `microsoft/playwright-cli` |
| `playwright-best-practices` | Playwright tests fail at random | web | `currents-dev/playwright-best-practices-skill` |
| `qa-test-planner` | A checklist for testing by hand on the phone | web | `softaworks/agent-toolkit` |
| `writing-verification-plans` | Planning the proof for an exit gate | start | `britt/agent-skills` |
| `agent-browser` | Clicking through the app to find problems | extra | `vercel-labs/agent-browser` |
| `webapp-testing` | A quick browser check with Python | extra | `anthropics/skills` |
| `testing-strategy` | Rethinking what to test and where | extra | `anthropics/knowledge-work-plugins` |
| `tdd` | The user finds strict test-first work too slow | extra | `mattpocock/skills` |

### Finding bugs

| Skill | Use it when | Group | From |
|---|---|---|---|
| `systematic-debugging` | Any bug, error or failing test | start | `obra/superpowers` |
| `diagnosing-bugs` | A bug that comes and goes | start | `mattpocock/skills` |
| `debugging-and-error-recovery` | The build broke after an update | start | `addyosmani/agent-skills` |
| `gh-fix-ci` | A GitHub check is failing | server | `openai/skills` |
| `chrome-devtools` | A bug only in the browser (needs its MCP server) | extra | `ChromeDevTools/chrome-devtools-mcp` |
| `memory-leak-debugging` | Memory keeps growing (needs the same MCP server) | extra | `ChromeDevTools/chrome-devtools-mcp` |
| `playwright-trace` | A browser test fails only on GitHub | extra | `https://github.com/microsoft/playwright/tree/main/packages/playwright-core/src/tools/skills/playwright-trace` |

### Code quality

| Skill | Use it when | Group | From |
|---|---|---|---|
| `find-bugs` | Checking the latest changes for bugs | start | `getsentry/skills` |
| `requesting-code-review`, `receiving-code-review` | A slice is finished, or a review has comments | start | `obra/superpowers` |
| `code-simplification` | Hard-to-read code must keep working the same | start | `addyosmani/agent-skills` |
| `typescript-magician` | TypeScript types are loose or full of `any` | server | `mcollina/skills` |
| `ponytail-debt` | Listing shortcuts that `ponytail` left for later | safety | `DietrichGebert/ponytail` |
| `tech-debt` | Listing what should be cleaned up first | safety | `anthropics/knowledge-work-plugins` |

### Security

| Skill | Use it when | Group | From |
|---|---|---|---|
| `security-and-hardening` | Sign-in, forms, uploads or user data | server | `addyosmani/agent-skills` |
| `owasp-security` | Checking the app against the OWASP list | safety | `agamm/claude-code-owasp` |
| `security-audit` | A full security check | safety | `cloudflare/security-audit-skill` |
| `differential-review` | Checking the security of a risky change | safety | `trailofbits/skills` |
| `supply-chain-risk-auditor` | Checking a package before adding it | server | `trailofbits/skills` |
| `gha-security-review` | GitHub Actions files changed | server | `getsentry/skills` |
| `semgrep`, `codeql` | Running a security scanner | extra | `trailofbits/skills` |
| `variant-analysis`, `fp-check` | One security bug was found; look for more, or confirm it | safety | `trailofbits/skills` |
| `skill-scanner` | Checking a new skill before using it | start | `getsentry/skills` |

### Speed

| Skill | Use it when | Group | From |
|---|---|---|---|
| `performance-optimization` | Anything is slow | web | `addyosmani/agent-skills` |
| `core-web-vitals` | The app opens slowly or feels slow | web | `addyosmani/web-quality-skills` |
| `web-quality-audit` | A full check of speed and accessibility | safety | `addyosmani/web-quality-skills` |
| `codspeed-optimize` | Speeding up one slow function (needs CodSpeed) | extra | `CodSpeedHQ/codspeed` |
| `web-perf` | A slow screen with no clear cause (needs browser tools) | extra | `cloudflare/skills` |
| `debug-optimize-lcp` | The main content appears late (needs Chrome's MCP server) | extra | `ChromeDevTools/chrome-devtools-mcp` |

### Git and GitHub

| Skill | Use it when | Group | From |
|---|---|---|---|
| `commit` | Making a commit | start | `getsentry/skills` |
| `commit-work` | Many mixed changes must become clean commits | start | `softaworks/agent-toolkit` |
| `pr-writer` | Writing a pull request | start | `getsentry/skills` |
| `iterate-pr` | Fixing a pull request until its checks pass | start | `getsentry/skills` |
| `finishing-a-development-branch` | A branch is finished | start | `obra/superpowers` |
| `using-git-worktrees` | Working on two things at once | start | `obra/superpowers` |
| `fix-merge-conflicts` | A merge conflict | start | `https://github.com/cursor/plugins/tree/main/cursor-team-kit/skills/fix-merge-conflicts` |
| `git-advanced-workflows` | Recovering lost commits or cleaning history | extra | `wshobson/agents` |
| `changelog-automation` | Writing "What's new" | extra | `wshobson/agents` |
| `gh-stack` | Splitting a huge change into small pull requests | extra | `https://github.com/vercel/next.js/tree/canary/.agents/skills/gh-stack` |

### Deploy

| Skill | Use it when | Group | From |
|---|---|---|---|
| `ci-cd-and-automation` | Setting up automatic checks and deploys | server | `addyosmani/agent-skills` |
| `github-actions-templates` | Writing a GitHub Actions file | server | `wshobson/agents` |
| `render-deploy`, `render-debug` | Deploying to Render, or finding out why it failed | server | `render-oss/skills` |
| `shipping-and-launch` | Before a deploy that matters | server | `addyosmani/agent-skills` |
| `docker-compose-patterns`, `docker-build-strategies`, `docker-project-foundations` | Docker, mainly the local database | server | `docker/skills` |

### Documents

| Skill | Use it when | Group | From |
|---|---|---|---|
| `documentation-and-adrs` | Recording a decision and why | start | `addyosmani/agent-skills` |
| `docs-update` | The docs no longer match the code | start | `warpdotdev/oz-skills` |
| `writing-for-agents` | Improving CLAUDE.md, rules or skills | start | `mattpocock/skills` |
| `mermaid-diagrams` | A diagram inside a markdown file | start | `softaworks/agent-toolkit` |
| `c4-architecture` | An overview of the system's parts | extra | `softaworks/agent-toolkit` |
| `archify` | A polished system, flow or database diagram | extra | `tt-a1i/archify` |
| `code-to-likec4` | Keeping diagrams as code | extra | `likec4/likec4` |
| `crafting-effective-readmes` | Writing the README | extra | `softaworks/agent-toolkit` |
| `documentation` | Organising the docs folder | extra | `mcollina/skills` |
| `writing-guidelines` | Checking the wording of docs | extra | `vercel-labs/agent-skills` |
| `humanizer` | Text in the app sounds stiff or robotic | ai | `blader/humanizer` |
| `doc-coauthoring` | A long document | extra | `anthropics/skills` |
| `docx`, `pptx`, `pdf`, `xlsx` | Word, PowerPoint, PDF or Excel files | extra | `anthropics/skills` |

### Long work and Claude's own setup

| Skill | Use it when | Group | From |
|---|---|---|---|
| `subagent-driven-development` | Carrying out a long plan with helper agents | start | `obra/superpowers` |
| `dispatching-parallel-agents` | Several unrelated problems at once | start | `obra/superpowers` |
| `session-handoff` | A long session ends with work left | start | `softaworks/agent-toolkit` |
| `planning-with-files` | One task lasts several days | extra | `OthmanAdi/planning-with-files` |
| `claude-md-improver` | CLAUDE.md is out of date | start | `anthropics/claude-plugins-official` |
| `skill-creator` | Turning a repeated job into our own skill | start | `anthropics/skills` |
| `writing-skills` | Writing or testing one of our own skills | start | `obra/superpowers` |
| `writing-hookify-rules` | Making a rule that cannot be broken | extra | `anthropics/claude-plugins-official` |
| `git-guardrails-claude-code` | Blocking dangerous Git commands (our hook already does) | extra | `mattpocock/skills` |
| `claude-automation-recommender` | Improving how Claude Code is set up here | extra | `anthropics/claude-plugins-official` |
| `session-report` | Finding what uses up the usage limit | extra | `anthropics/claude-plugins-official` |
| `agents-md` | Other AI tools also work on this project | extra | `getsentry/skills` |

### Updates

| Skill | Use it when | Group | From |
|---|---|---|---|
| `deprecation-and-migration` | Replacing old code or changing stored data | server | `addyosmani/agent-skills` |
| `dependency-updater` | Updating packages safely | server | `softaworks/agent-toolkit` |
| `dependency-upgrade` | Moving to a new major version | extra | `wshobson/agents` |
| `antfu-upgrade-deps` | Routine package updates | extra | `antfu/skills` |
| `doc-and-modernize` | Understanding and updating an old project | extra | `github/awesome-copilot` |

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

### Frontend code

| Skill | Use it when | From |
|---|---|---|
| `frontend-ui-engineering` | Frontend work without React | `addyosmani/agent-skills` |
| `next-dev-loop` | Checking a Next.js change while it runs | `vercel/next.js` |
| `vue-best-practices` | The project uses Vue | `vuejs-ai/skills` |
| `seo` | The page should be found on Google | `addyosmani/web-quality-skills` |

### Backend

| Skill | Use it when | From |
|---|---|---|
| `nestjs-best-practices` | NestJS | `Kadajett/agent-nestjs-skills` |
| `hono` | Hono | `honojs/skills` |
| `fastapi` | FastAPI | `https://github.com/fastapi/fastapi/tree/master/fastapi/.agents/skills/fastapi` |
| `flask-expert` | Flask | `Jeffallan/claude-skills` |
| `django-patterns`, `django-security` | Django | `affaan-m/ECC` |
| `springboot-patterns` | Java Spring Boot | `affaan-m/ECC` |
| `better-auth-best-practices` | Login with the Better Auth library | `better-auth/skills` |
| `stripe-best-practices` | Payments with Stripe | `stripe/ai` |
| `inngest-setup` | Background jobs with Inngest (needs an account) | `inngest/inngest-skills` |
| `trigger-tasks` | Background jobs with Trigger.dev (needs an account) | `triggerdotdev/skills` |

### Databases

| Skill | Use it when | From |
|---|---|---|
| `mysql` | MySQL | `planetscale/database-skills` |
| `mongodb-schema-design`, `mongodb-query-optimizer`, `mongodb-connection` | MongoDB | `mongodb/agent-skills` |
| `prisma-client-api` | Prisma | `prisma/skills` |
| `redis-core` | Redis for caching, sessions or leaderboards | `redis/agent-skills` |
| `neon-postgres` | Neon (needs an account) | `neondatabase/agent-skills` |
| `clickhouse-best-practices` | ClickHouse analytics | `ClickHouse/agent-skills` |
| `query` | Exploring data files with DuckDB | `duckdb/duckdb-skills` |
| `using-dbt-for-analytics-engineering` | Data pipelines with dbt | `dbt-labs/dbt-agent-skills` |

### AI features

| Skill | Use it when | From |
|---|---|---|
| `langchain-build-agent` | Agents or RAG in Python with LangChain | `langchain-ai/langchain-skills` |
| `qdrant-search-quality` | Qdrant search gives poor results | `qdrant/skills` |

### Code quality

| Skill | Use it when | From |
|---|---|---|
| `modern-python` | Setting up or cleaning a Python project | `trailofbits/skills` |

### Performance

| Skill | Use it when | From |
|---|---|---|
| `next-bundle-optimizer` | A Next.js app downloads too much code | `vercel/next.js` |
| `k6` | Testing with many users at once | `grafana/skills` |
| `vercel-optimize` | A Vercel app is slow or costs too much | `vercel-labs/agent-skills` |

### Deployment

| Skill | Use it when | From |
|---|---|---|
| `deploy-to-vercel` | Hosting on Vercel | `vercel-labs/agent-skills` |
| `deploy` | Hosting on AWS (can cost money) | `awslabs/agent-plugins` |
| `azure-prepare` | Hosting on Azure (can cost money) | `microsoft/azure-skills` |
| `terraform-skill` | Managing cloud setup with Terraform | `antonbabenko/terraform-skill` |
| `kubernetes-skill` | Kubernetes | `LukasNiessen/kubernetes-skill` |
| `opentelemetry` | Tracing requests across services | `grafana/skills` |

### Mobile apps

| Skill | Use it when | From |
|---|---|---|
| `expo-router`, `expo-ui`, `expo-native-ui`, `expo-animation`, `expo-data-fetching`, `expo-upgrade` | Expo apps | `expo/skills` |
| `expo-web-to-native` | Turning a website into a phone app | `expo/skills` |
| `vercel-react-native-skills` | Any React Native code | `vercel-labs/agent-skills` |
| `react-native-best-practices` | A React Native app is slow | `callstackincubator/agent-skills` |
| `android-cli`, `edge-to-edge`, `adaptive`, `navigation-3`, `jetpack-compose-performance`, `testing-setup` | Native Android with Kotlin | `android/skills` |
| `flutter-apply-architecture-best-practices`, `flutter-build-responsive-layout`, `flutter-fix-layout-issues`, `flutter-add-widget-test`, `dart-fix-runtime-errors` | Flutter apps | `flutter/agent-plugins` |
| `swiftui-expert-skill` | iPhone apps with SwiftUI (needs a Mac) | `AvdLee/SwiftUI-Agent-Skill` |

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
