# Phase 7: Chat

**Goal.** You can run your whole day by talking to the app.

**Read first.** `docs/03-backend-architecture.md`, sections 7.3, 8, 11. `docs/04-ui-ux-spec.md`, sections 6.5, 7.4, 7.7. `docs/01-prd.md`, sections 7.8 to 7.11, 7.14, 8, 10.

**Skills that matter most.** `ai-prompt-work`, `change-set-work`, `tool-design`, `context-optimization`, `error-discovery`, `better-writing`, `test-driven-development`.

**You do.** Talk to it the way you really talk, with typos and half sentences.

## Slices

- [x] 7.1 Simple commands understood by code, without AI: done, progress, undo, "what's my day" (CHT-1, CHT-2)
- [x] 7.2 Chat screen, and recovery after a lost connection (VEW-4)
- [x] 7.3 What the AI may mean, in fixed fields. Each one only makes a proposal (D41).
- [x] 7.4 Compact context under 5,000 tokens (03, section 11.5)
- [x] 7.5 Add, change dates, and questions about the plan with true answers from the data (CHT-4)
- [x] 7.6 "Finished it" works from the context (CHT-5), one short question if it is truly unclear (CHT-6)
- [x] 7.7 Life changes: sick, going out, no laptop. Effect and length, not the medical reason (CHT-3, SUD-1, SUD-2).
- [x] 7.8 Proposal cards inside the chat, small changes applied with undo
- [x] 7.9 The overload conversation: tell, offer to stretch, move, or let you choose (OVL-1)
- [x] 7.10 Honest once, then it respects your decision (TRU-6)
- [x] 7.11 Without AI the simple commands still work, and the app says so
- [ ] 7.12 Evaluation set grown to 100 cases, with typos, mixed languages you use, and traps

## Exit gate

- [ ] **Zero** evaluation cases in which a big change is applied without your yes
- [x] The conversation from the PRD, section 10.4 works word for word in spirit
- [x] Undo works after every change made by chat
- [x] Every date and number in an answer matches the database, checked by a test
- [ ] A normal day of use stays under the free AI limit
