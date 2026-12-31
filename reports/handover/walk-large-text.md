# walk-large-text

- Base: 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (l2/ready-next-1580b)
- Branch: l2/walk-large-text
- Files owned: none (report reports/walk-large-text.md)

## Task

Every screen at 200% text size, at 320, 375, 768 and 1280 px wide: start, new draft, Brief, Questions, Sections, send sheet, Authorities, Check and download, settings, guide. Read and run only; no repair in files that OWNED-BY-L1.md lists. Use made-up people and sample texts. For each fault: how to repeat it, what is expected, file and line, HIGH, MEDIUM or LOW, and the smallest repair. A fault in a file that L1 does not own may be repaired on the same branch, one commit each, with its test. Leave out the phone navigation bar over the next-line bar: L1 is repairing it.

## Expected

Nothing is cut off, covered or out of reach, and no page scrolls sideways.

## Tests

Browser specs with the text size of the existing accessibility walk.

Rules for every piece: base commit 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (branch l2/ready-next-1580b). One branch per piece, l2/<name>. A new draft is one with paperLayout 2 (isNewPaperLayout); an older draft must print, warn, block and send exactly as at 8bb921a8, and the pin files stay unchanged. Smallest repair, with a test that fails before it. Only Hindi words that are already in the code. No new wording of law. Run the nearest tests, the type check, lint and the privacy check.
