# walk-two-tabs

- Base: 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (l2/ready-next-1580b)
- Branch: l2/walk-two-tabs
- Files owned: none (report reports/walk-two-tabs.md)

## Task

Reload, back and forward, two tabs on one draft, a full browser storage, and offline in the middle of typing: in Brief, Questions, a section's text box and the notes before download. Read and run only; no repair in files that OWNED-BY-L1.md lists. Use made-up people and sample texts. For each fault: how to repeat it, what is expected, file and line, HIGH, MEDIUM or LOW, and the smallest repair. A fault in a file that L1 does not own may be repaired on the same branch, one commit each, with its test.

## Expected

No typed word is lost without a clear message, and an older tab never overwrites newer work silently.

## Tests

Unit or browser tests for each fault found.

Rules for every piece: base commit 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (branch l2/ready-next-1580b). One branch per piece, l2/<name>. A new draft is one with paperLayout 2 (isNewPaperLayout); an older draft must print, warn, block and send exactly as at 8bb921a8, and the pin files stay unchanged. Smallest repair, with a test that fails before it. Only Hindi words that are already in the code. No new wording of law. Run the nearest tests, the type check, lint and the privacy check.
