# walk-guide

- Base: 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (l2/ready-next-1580b)
- Branch: l2/walk-guide
- Files owned: docs/guide files that OWNED-BY-L1.md does not list

## Task

Read each page of the guide against the app at the base commit: names of screens, buttons and steps, and what a check blocks. Read and run only; no repair in files that OWNED-BY-L1.md lists. Use made-up people and sample texts. For each fault: how to repeat it, what is expected, file and line, HIGH, MEDIUM or LOW, and the smallest repair. A fault in a file that L1 does not own may be repaired on the same branch, one commit each, with its test.

## Expected

Every quoted button and heading exists word for word, and no page promises what the app does not do.

## Tests

The guide tests that compare names with the message files.

Rules for every piece: base commit 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (branch l2/ready-next-1580b). One branch per piece, l2/<name>. A new draft is one with paperLayout 2 (isNewPaperLayout); an older draft must print, warn, block and send exactly as at 8bb921a8, and the pin files stay unchanged. Smallest repair, with a test that fails before it. Only Hindi words that are already in the code. No new wording of law. Run the nearest tests, the type check, lint and the privacy check.
