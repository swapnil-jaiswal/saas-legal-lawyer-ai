# w-demand-digits

- Base: 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (l2/ready-next-1580b)
- Branch: l2/w-demand-digits
- Files owned: packages/core/src/noticeDemand.ts and its tests

## Task

A cheque notice in Hindi that uses Devanagari digits: the advocate types the amount as १,२५,०००. The demand paragraph prints 1,25,000, while the dates beside it use Devanagari digits. The amount is turned into ordinary digits for the check and never turned back.

## Expected

The amount prints in the digits of the draft. Every check still compares the plain value. The fixed numbers 15, 138 and 1881 stay as they are.

## Tests

noticeDemand tests, plus one that builds a new Hindi cheque notice in both digit styles, with and without paise.

Rules for every piece: base commit 0b44b78cde35ad3a0473085bd6ddd8f50b6228d8 (branch l2/ready-next-1580b). One branch per piece, l2/<name>. A new draft is one with paperLayout 2 (isNewPaperLayout); an older draft must print, warn, block and send exactly as at 8bb921a8, and the pin files stay unchanged. Smallest repair, with a test that fails before it. Only Hindi words that are already in the code. No new wording of law. Run the nearest tests, the type check, lint and the privacy check.
