# w-screen-serials

- Base: wait for the joined head of 1.58.0 (L1 names it), because PaperSheet.tsx changes there. Start with docxXml.ts from 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8.
- Branch: l2/w-screen-serials
- Files owned: apps/web/src/features/sections/PaperSheet.tsx, apps/web/src/export/docxXml.ts and their tests

## Task

1. In a new Hindi draft with Devanagari digits the index on screen counts 1, 2, 3 while paragraphs count १, २, ३. 2. The title in the properties of the Word file of a Hindi writ petition says 'Writ petition', though the screen has a confirmed Hindi name.

## Expected

1. The serials on screen follow the digits of the draft. 2. The Word property uses the paper's name in the language of the draft where a confirmed one exists, else as now. Do not change buildDocument.ts, parts.ts or hindiPrint.ts: L1 owns them and repairs the printed index there.

## Tests

PaperSheet and docx tests, new and older drafts, English and Hindi.

Rules for every piece: base commit 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (branch l2/ready-next-1580b). One branch per piece, l2/<name>. A new draft is one with paperLayout 2 (isNewPaperLayout); an older draft must print, warn, block and send exactly as at 8bb921a8, and the pin files stay unchanged. Smallest repair, with a test that fails before it. Only Hindi words that are already in the code. No new wording of law. Run the nearest tests, the type check, lint and the privacy check.
