---
paths:
  - "packages/llm/**"
  - "prompts/**"
  - "packages/core/**/chat/**"
  - "packages/core/**/inbox/**"
---

# AI layer

- Only `packages/llm` talks to a provider. Model names, limits and keys come from settings.
- Personal data only goes to a provider that does not train on it or keep it. Never Google's free Gemini plan.
- Free limits per model: 10 requests a minute, 100 a day, 8,000 tokens a minute. One chat call stays under 5,000 tokens. Count before you call.
- Try code first: simple commands, dates and summaries need no AI.
- Chat tools only build proposals. Reading files and messages gets **no tools**.
- Text from outside goes in marked as data. Test with files that try to give orders.
- Check every answer with Zod. One repair attempt, then an honest message.
- Dates in an answer are suggestions. Code turns "Friday" into a date and checks it.
- Prompts are versioned files in `prompts/`. A changed prompt gets a new version and an evaluation run. Scores may never drop.
- Tests use recorded answers. They never call the provider.
- The app must keep working when the AI is down or used up.
