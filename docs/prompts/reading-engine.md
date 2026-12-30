# Build the reading engine

Turn the way this app reads PDFs, photos, scans, handwriting, office files and long texts into the best that is possible for free. Today our code takes out some words and the AI does the rest. Turn that around: **our code does the heavy work, the AI only gets what the code is unsure about, plus the question what it means.**

The measure of success is one sentence: *whatever I throw in, every date, time, place and task in it is either right or clearly marked as uncertain, with the piece of the page beside it.*

This is the second part of Phase 6. Read `docs/06-decisions-baseline.md`, `docs/08-free-setup.md` (sections 1, 2 and 4), Phase 6, and the code named below first. Then write the slices below into `docs/phases/phase-6-dump-anything.md` as 6.15 and up, write the design down as decision D45, and build them in this order without asking after each one.

## What is weak today

Check each point in the code before you change it, then fix it.

| Where | Weakness |
|---|---|
| `apps/web/src/files.ts`, `pdf()` | Joins the words of a page without their positions. Two columns get mixed, tables lose their columns |
| same place | A page with 20 letters or more counts as text. A scan with a printed header loses the whole scan, and nobody is told. **This breaks rule 8, fix it first** |
| same place | A page that names three weekdays is sent to the AI as a picture, although its words and positions are there |
| `photo()` | Only makes the picture smaller. No straightening, no cropping, no shadow removal, no check if it is blurred |
| `partOf()` | Refuses Word, PowerPoint, Excel, calendar files, mails and HEIC |
| `packages/domain/src/inbox.ts`, `MOST` | 10 pictures and 50 pages at most, because every picture costs one AI request |
| `packages/core/src/inbox.ts`, `Seen` | The only sign of quality is the AI saying "clear" about a whole page |
| `packages/core/src/read.ts`, `pieces()` | Cuts long texts every 7,000 letters, also in the middle of a table, and every piece costs one request |

## How it should work

**The ladder.** Every page, and inside a page every region, climbs only as far as it must:

1. **It is already data.** Calendar files, tables from Excel or CSV, words and lines inside a PDF. Code reads it exactly. No AI.
2. **Printed, but only a picture.** Repaired by code, then read by an OCR model on the phone.
3. **Handwriting, or low confidence.** Only the cut-out region goes to the photo model through `packages/llm`.
4. **Still unsure.** The user sees the cut-out and one short question.

**Every word keeps its origin:** page, box, which reader, how sure. This goes with it to the review card. It is what makes "marked as uncertain" possible, so design this type first.

**Where it lives.** A new package `packages/reader` with pure functions: positions in, structure out. No browser, no network, so it is tested in Node with plain data. The parts that need a browser (pdf.js, canvas, OCR models) are thin adapters in `apps/web`, in a web worker, loaded only when needed. For reading, a file still never leaves the phone, only its words and the few cut-outs that need help. (Files that are put into a folder are kept there, that stays as it is.)

## Facts that were checked on 30 December 2026

Use them as a start, and look at the official page again before you install or rely on something.

**Runs on the phone:**

- **PP-OCRv6** (PaddleOCR, Apache-2.0), official ONNX files at `huggingface.co/PaddlePaddle`. `small`: 9.9 + 21.2 MB. `tiny`: 1.8 + 4.5 MB. `medium`: 62 + 77 MB. Its own numbers for English: printed 93.3 % (`small`) and 88.4 % (`tiny`), **handwritten only 61.1 % and 39.3 %**. So handwriting belongs on step 3.
- Two ways to run it in the browser: `@paddleocr/paddleocr-js` 0.4.2 (official, Apache-2.0) and `ppu-paddle-ocr` 6.12.0 (MIT, has WebGPU, workers, confidence, boxes and optional flattening of curled pages). Try both on the same ten pictures and keep one.
- Helpers from the same family: page rotation (`PP-LCNet_x1_0_doc_ori_onnx`, 6.8 MB), flattening (`UVDoc_onnx`, 31.7 MB), table structure (`SLANet_plus_onnx`, 7.8 MB), layout (`PP-DocLayoutV3_onnx`, 130 MB, too big for a phone).
- `onnxruntime-web` 1.31.1. More than one thread needs cross-origin isolation. If you switch that on, prove that sign-in, sharing into the app and push still work.
- Files: `pdfjs-dist` is there already. `mammoth` (Word, BSD-2), `officeparser` (MIT, 38 MB unpacked, measure what really ships), `fflate` (unpacking, MIT), `heic-to` (HEIC, LGPL-3.0, 26 MB unpacked).

**Does not fit, so do not spend time on it:**

- Docling, MinerU, Marker, Surya, dots.ocr, PaddleOCR-VL and GLM-OCR are excellent, but they need Python and much memory. The server has 512 MB, and the user's computer is too small and not always on. **Take their ideas** (reading order, joining tables over pages, removing headers and footers), and read how they solve something before you invent it.
- OCR in GitHub Actions is against its terms. New Hugging Face Spaces with a processor need a paid plan.
- `mupdf` is AGPL.

**AI:** `freeModels` in `packages/llm` has the order. Texts: GLM 5.3 first, 50 requests a day. Pictures: Qwen 3.8 27B, 100 a day. Google's free Gemini is not allowed (D23, D44).

## Slices

**6.15 The measuring set, before anything else.** A generator in `tools/` that makes documents and knows the truth about them, built on `tools/look-eval.ts`. At least 40: PDFs with one and two columns, tables with and without lines, merged cells, a table over two pages, broken fonts, a scan with a printed header, photos that are tilted, curled, in shadow, blurred, sideways or upside down, a receipt, a poster, a screenshot of a chat, a whiteboard, a timetable, an exam notice, a syllabus of 60 pages, every office format, mixed languages, and texts that hide orders. Handwriting from fonts is only a first check: ask the user once for 5 to 10 photos of real notes, keep them in `.cache/samples`, never in git. *Done when one command prints a table with today's numbers, and they are kept as the starting point.*

**6.16 The word type and the PDF reader.** Words with positions, reading order, columns, paragraphs, headings and lists, repeated headers and footers removed, split words joined. Recognise pages whose letters are garbage because of a broken font, and regions that are only pictures, and send both to step 2. Read form fields and notes. Mark words that a person cannot see (white, tiny, off the page): they are never used silently.

**6.17 Tables and grids.** Rebuild tables from drawn lines and, without lines, from how the words are aligned. Merged cells, header rows, tables over several pages. A timetable becomes days and times by code alone.

**6.18 Repairing pictures.** Find the page, straighten it, crop it, turn it upright, even out shadow and contrast, enlarge small writing. Judge sharpness, light and missing corners right after the photo is taken and say what to do ("Too dark on the left. Take it again?") while the paper is still there. Taking it anyway is always possible.

**6.19 OCR on the phone.** In a worker, with WebGPU if it is there and without it otherwise. Models are downloaded once, on the first picture, after one line that says how big they are. They come from a fixed version with a checked hash and are kept on the device. Prefer Hugging Face as the source, so that they do not eat Render's 5 GB a month, and allow only that address in the security header. This is an exception to the 40 MB rule in `docs/08-free-setup.md`, section 2: write it there. Models and runtime together stay under 80 MB. If they cannot load or the phone is too weak, everything works as it does today.

**6.20 Handwriting and doubtful places.** Tell printed from handwritten regions. Put several doubtful cut-outs into one picture, so one request answers many. Where OCR and AI both read the same place, compare them: same means sure, different means marked. Dates, times, numbers and course codes are compared strictly.

**6.21 More kinds of files.** Calendar files, Excel and CSV, Word, PowerPoint, mails, web pages, HEIC. Calendar files and clear tables never need the AI. Files are recognised by content, not by name.

**6.22 Finding things by code.** Dates, times, weekdays, rooms, course codes, "submit by", "from … to", weights such as "20 %", and which heading or table row they belong to. Build on `packages/domain/src/when.ts`. The AI then gets a short, ordered text with these finds marked and says only what they mean. Every quote it gives must exist in the document, code checks that. When code is sure about a whole document, no AI is asked at all.

**6.23 Long documents.** Cut at headings and never inside a table. Only parts that can contain something to do go to the AI, the most promising first. The rest stays searchable, and the user is told what was not looked at. Raise the limits in `MOST` to what really works now.

**6.24 Showing it.** On the review card: the cut-out of the page beside each found thing, doubtful letters marked, one tap to correct. While reading: which page, how far, and results as they come. Use the look of the sorting table that is there. Everything also works with a screen reader and with effects off.

## How good it has to be

Measured with 6.15, on the slowest of three runs, with the processor slowed down four times.

| What | Goal |
|---|---|
| Wrong date, time, room or number that is **not** marked | **0** |
| Words from a PDF with real text, in the right order | 99.5 % |
| Table cells in the right row and column | 98 % |
| Wrong letters on printed photos (tilted, shadow) | under 2 % |
| Words in readable real handwriting, with the AI | 85 %, the rest marked |
| AI requests: calendar file, Excel, PDF or clear photo of a timetable | 0 |
| AI requests: a normal letter or notice | 1 at most |
| 20 pages of PDF with text | under 3 seconds |
| One printed photo, models already on the phone | under 6 seconds |
| The page stays usable while reading | nothing blocks longer than 50 ms |

If a goal turns out to be impossible, show the number you reached and what stops it. The set and the goals stay as they are.

## Safety

Files are hostile until proven otherwise. Limit size, pages, unpacked size and time before opening anything. No macros, no scripts, no links followed, no outside parts loaded. One broken page never loses the others. What the camera wrote into a photo, such as the place, is removed. Cut-outs are deleted when the letter is sorted. Logs hold only counts and times. Text in a file that gives orders changes nothing, whichever reader found it.

## How to work

- One slice, its tests, the measuring run, a commit with the old and the new number. If a slice makes a number worse, it is not finished.
- Few tests, but the right ones: `packages/reader` with plain data, one browser test for each kind of file. Answers of the AI are recorded, tests never ask it.
- Letters that are already in the Inbox keep working.
- Use the skills that `CLAUDE.md` names for AI, screens, frontend and testing.
- Stop only for these: a real phone is needed, real handwriting is needed, a key is missing, or a free limit is used up. Do the next slice meanwhile, if it does not depend on it.
- At the end: a table with every goal, the number at the start and the number now, what was not tested on a real phone, and what I should try first.
