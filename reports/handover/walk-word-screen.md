# walk-word-screen

- Base: 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (l2/ready-next-1580b)
- Branch: l2/walk-word-screen
- Files owned: none (report reports/walk-word-screen.md)

## Task

For all 23 paper types, a new English draft with two people on each side: compare the paper on screen with the text of the Word file line by line: cause title, index, numbers, headings, annexure marks, dates, signature block, verification. Read and run only; no repair in files that OWNED-BY-L1.md lists. Use made-up people and sample texts. For each fault: how to repeat it, what is expected, file and line, HIGH, MEDIUM or LOW, and the smallest repair. A fault in a file that L1 does not own may be repaired on the same branch, one commit each, with its test.

## Expected

The same words in the same order, and each number once.

## Tests

A table with one line per paper type, and a test for each fault.

Rules for every piece: base commit 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (branch l2/ready-next-1580b). One branch per piece, l2/<name>. A new draft is one with paperLayout 2 (isNewPaperLayout); an older draft must print, warn, block and send exactly as at 8bb921a8, and the pin files stay unchanged. Smallest repair, with a test that fails before it. Only Hindi words that are already in the code. No new wording of law. Run the nearest tests, the type check, lint and the privacy check.
