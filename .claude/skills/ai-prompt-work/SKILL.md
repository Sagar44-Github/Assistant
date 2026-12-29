---
name: ai-prompt-work
description: How to work on the AI parts of the assistant app - reading dumps, PDFs and photos, chat, tools, prompts, the free provider and the evaluation set. Use for every change to packages/llm or prompts, when the AI misunderstands something, or when AI limits are a problem.
---

# Work on the AI

Read `docs/03-backend-architecture.md`, sections 11 and 12, and `docs/08-free-setup.md`, section 4.

1. **Does it need AI at all?** Ticks, simple commands, dates, sums and standard sentences are done by code.
2. **Case first.** Add the example that should work, or that went wrong, to the evaluation set with the expected result. Replace names and private details. Run it and see it fail.
3. **Change one thing:** the prompt, the schema, the context or the model. Not several at once.
4. **Keep it small.** Short instructions, few good examples, only the data this task needs. Print the token count. One chat call stays under 5,000.
5. **New version** of the prompt file with one line about why. Old versions stay.
6. **Run the evaluation set.** Spread it over the free daily limit and compare with the stored scores. A better score in one place that costs another is not finished.
7. **Always run the safety cases:** a file that gives orders, a message that asks for a big change, invented dates, mixed languages, empty and very long input. **Not one** big change may be applied without a yes.
8. **Break it:** provider down, limit reached, broken JSON, cut-off stream. The user keeps their text and gets an honest message.

New model or provider? Check the official page for price, limits and data rules first. Personal data goes only to a provider that does not train on it or keep it. Then change the configuration, not the code, and run everything.
