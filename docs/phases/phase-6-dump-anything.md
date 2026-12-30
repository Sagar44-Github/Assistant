# Phase 6: Dump anything

**Goal.** Messy text, photos, PDFs and shared messages become clean items that you confirm.

**Read first.** `docs/03-backend-architecture.md`, sections 11, 12, 16. `docs/08-free-setup.md`, section 4. `docs/04-ui-ux-spec.md`, sections 7.8, 7.9.

**Skills that matter most.** `ai-prompt-work`, `security-and-hardening`, `error-discovery`, `write-judge-prompt`, `test-driven-development`, `find-docs`, `break-ui`.

**You do.** Collect about 30 real examples (timetables, notices, messages), with names and private details removed. Switch on Zero Data Retention in Groq.

## Slices

- [x] 6.1 LLM gateway: one adapter, model names from settings, timeouts, retries, counting requests and tokens, stopping before the free limit *Since D44 a list of several providers, settings are only the keys.*
- [x] 6.2 Recorded answers for tests, so the test run never calls the AI *`packages/testkit/src/recorded.ts`.*
- [ ] 6.3 The evaluation set and its runner, which can pause at the daily limit and continue *Built with 30 made-up cases (`node tools/ai-eval.ts`), 36 of 37 things right. Open: the real examples of the user.*
- [x] 6.4 Prompt and schema for text: type, date, importance, effort, folder, scene, parts (UND-1, UND-2, EFF-1, FLD-5, VEW-8) *32 of 32 right in 27 cases with `read/v3`, estimates of time are checked too. Parts go into the notes, the folder is the line on the letter board until there are folders.*
- [x] 6.5 Date rules: "Friday", "the 12th", "next week", missing years, both date orders, always checked by code *`packages/domain/src/when.ts`.*
- [x] 6.6 Dump box with paste, camera and files, from any screen (CAP-1, CAP-2) *`apps/web/src/dump.tsx`. `N` opens it too. Open: camera and paste on a real phone.*
- [x] 6.7 PDFs read in the browser, scanned pages and photos through the vision model *`apps/web/src/files.ts`, `prompts/look`. Tried with a made-up photo. Open: a photo from a real phone, a real scan.*
- [x] 6.8 Review cards: edit, remove, confirm, and a source line for uncertain ones (CAP-4) *`/inbox`, `/inbox/:id`, `apps/web/src/inbox.tsx`.*
- [x] 6.9 One short question when something is really unclear (UND-3) *`Question` in `packages/domain/src/plan.ts`, made in `packages/core/src/read.ts`.*
- [x] 6.10 Timetable as a weekly grid to check, then repeating every week (FIX-1) *`Timetable` in `apps/web/src/inbox.tsx`. The end of the term and every second week are read too, corrections survive a reload.*
- [x] 6.11 Sharing from other Android apps, also when offline or signed out (CAP-3) *The service worker puts it into `apps/web/src/outbox.ts`, `share.ts` reads and sends it. The throw-in box uses the same way without a connection. Open: the share menu of a real phone.*
- [x] 6.12 Files deleted after reading, kept when they are put into a folder, with a setting to keep all (D12, D30) *Files never leave the phone, only their words and small pictures do. The words go a day after sorting. "Keep the words of my letters" in Settings, "Letters I kept" in the Inbox. Keeping the file itself in a folder comes with the folders in 8.1.*
- [x] 6.13 Attack tests: a file that says "delete all tasks" or "ignore your rules" changes nothing *`inbox.db.test.ts` with an AI that obeys, and five cases with the real one. One hidden order made it leave out a class, so lines with a weekday and a time that nothing was made of are shown now (`overlooked`).*
- [x] 6.14 No AI: the dump is saved, a clear message appears, and it is read later

**Second part: the reading engine** (D45). The code does the heavy work, the AI only gets what is doubtful. The whole wish, the goals and the safety rules are in `docs/prompts/reading-engine.md`. The numbers are made with `node tools/read-eval.ts` and kept in `tools/read-scores.json`.

- [x] 6.15 The measuring set: 40 and more made-up documents whose truth is known, and one command that prints a table *55 documents, `tools/read-set.ts` and `tools/read-eval.ts`. At the start: 71 wrong numbers that nobody marks, 103 that get lost without a word, 66 % of the words of a PDF, no table cell. Open: 5 to 10 photos of real handwriting from the user, in `.cache/samples`.*
- [x] 6.16 The word type (page, box, reader, how sure) and the PDF reader: reading order, columns, paragraphs, headings, repeated headers, pages with broken letters, regions that are only pictures, form fields, hidden words *`packages/reader/src/pdf.ts` and `layout.ts`, `apps/web/src/reading/pdf.ts`. It reads the drawing orders of a page, so it also knows colors, what was painted over a word, and lines. All words in the right order in 18 of 22 made-up PDFs, 90.5 % over all of them (66.1 % before). A scan under a printed header is read as a picture now.*
- [x] 6.17 Tables from lines and from alignment, merged cells, over several pages. A timetable without AI. *`packages/reader/src/table.ts`. All fields in the right place in the 9 made-up PDFs with real letters (0 % before). Tables in photos follow with 6.19.*
- [x] 6.18 Pictures: find the page, straighten, crop, turn, even out the light. Say at once if a photo is bad *`packages/reader/src/picture.ts`, in a worker, about a second. A page that is bent is flattened with the direction of its own lines (`hangOf`).*
- [x] 6.19 OCR on the phone, models loaded once, with a checked hash *PP-OCRv6 on onnxruntime-web, with our own thin code around it (`packages/reader/src/ocr.ts`, `apps/web/src/reading/engine.ts`), 27 MB once, after a yes. Printed photos: 0.0 % wrong letters (100 % before, nothing was read), 5 seconds each, the page never stops. Compared on the same ten pictures: `@paddleocr/paddleocr-js` read upright photos just as well, but upside down 91 % wrong, no reading order, 23 MB more. `ppu-paddle-ocr` crashed the page every time. PDFs are read in a worker too: 20 pages in 0.2 s (1.1 s before). Learned: every new picture size keeps its own memory on the graphics chip, so only a few fixed sizes are used.*
- [x] 6.20 Handwriting and doubtful places: cut-outs to the photo model, both readings compared *`packages/reader/src/help.ts`, prompt `lines/v1`. Up to 24 doubtful lines go in one picture. Both say the same: sure. They differ: the word stays marked and the card says it. Not proved: real handwriting, and the photo model itself (needs a key).*
- [x] 6.21 Calendar, Excel, CSV, Word, PowerPoint, mails, web pages, HEIC. Own small readers in `packages/reader/src` (`papers`, `office`, `calendar`, `mail`), only `fflate` for the zip. No macro, link or outside part is touched, 80 MB unpacked is the most. Hidden sheets, rows, slides and words are left out and said. HEIC loads `heic-to` (1 MB sent) with the first such photo. Old `.doc`, `.xls`, `.ppt` get advice
- [x] 6.22 Dates, times, rooms, codes and weights found by code, the AI only says what they mean. `packages/core/src/finds.ts`: timetables, calendars and tables with dates need no AI. All or nothing for each table, what is not certain goes to the AI as it is. Lines with a date that nothing was made of are shown. **Open:** marking the finds inside the text for the AI needs a new prompt version, and that has to be measured with a valid key
- [x] 6.23 Long documents: cut at headings, only promising parts to the AI, and say what was not looked at. `packages/domain/src/long.ts`, at most three questions for one letter. 200 pages and 30 scanned pages are the most
- [x] 6.24 The cut-out beside each found thing, doubtful letters marked, progress while reading. The pages stay on the phone (`apps/web/src/views.ts`) and go when the letter is sorted. The place comes from the origin of every word (`spotsOf` in `packages/domain/src/inbox.ts`). A tap on a doubtful word opens the form. **Open:** a look at it on the real phone. The second reader (`lines/v1`) got 6 of 6 made-up handwritten lines right, real handwriting is still missing

## Exit gate

- [ ] Your real timetable and a real exam notice come out right, or the wrong parts are clearly marked *(the real timetable came out all correct on the phone, 30 December 2026; the exam notice is open)*
- [ ] Nothing is saved without your confirmation, in any test
- [ ] All attack tests pass
- [ ] The evaluation scores are written down as the level that may never drop
- [ ] No message text or file content appears in any log
