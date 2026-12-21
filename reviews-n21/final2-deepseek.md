CHANGES NEEDED

Read-only final re-check of `git diff 52643894..0df99ac4` at tip `0df99ac4` on `l2/review-final2` (base `n21/release`). No product code changed or committed; only this report.

Earlier findings in `origin/l2/review-f6:reviews-n21/final-fix-deepseek.md`
- #1 HIGH (runSection lost paragraphs on injected doc-answer tokens): FIXED. `runSection.ts:75-80` now builds the same `withDocAnswerHidden(registerMap, definition, matter.docAnswers, matter.facts)` map before `buildSectionRequest`, and uses it for `build`, `knownTokens` and both `unmaskDeep` calls.
- #2 MEDIUM (single-word and lower-case unregistered names reached the relay): NOT FIXED. Lower-case names are now caught only when the whole answer is the name or a name cue such as "signed by" precedes it; single-word capitalised names and lower-case names after ordinary "is" still reach the relay (see finding 4 below).
- #3 HIGH (annexure-only packet in one-PDF-per-application mode): FIXED by blocking. `pdfJoinChecks.ts:227-232` adds the blocking `no_principal_paper` check and `PdfJoinPanel.tsx:426-437,449,466-469,906-907` disables Make and stops it. `planApplicationOutputs` can still return the orphan group, but the export path refuses it.
- #4 LOW (older margin write failure left alert on screen): FIXED. `MatterWorkspace.tsx:1272-1283,1572-1598` keeps a per-document sequence, ignores older settle callbacks, ignores unmounted settles, and a newest success clears only that document's error.

Findings

1. MEDIUM — New lower-case-name detector masks ordinary legal phrases and amounts as person names.
Files: `packages/core/src/masking.ts:1467-1477` (`lowerNameRuns`, whole-answer branch), used by `apps/web/src/drafting/docAnswerNames.ts:33-38,71-75`.
Exact input: a document answer or confirmed fact whose whole text is `without prejudice` (also `ex parte`, `prima facie`, `rupees fifty thousand`).
What happens: `docAnswerNamesNotInRegister` returns the phrase as a name and `withDocAnswerHidden` adds `[[PARTY_2]]`; the outgoing body becomes `[[PARTY_2]]` instead of the phrase. CONFIRMED by a local vitest probe (`withDocAnswerHidden` + `maskDeep`; probe deleted).
What should happen: legal phrases and amounts stay in clear and are never added to the mask map.
One-line fix: add the ordinary legal Latin phrases and currency/amount words (`without`, `prejudice`, `ex`, `parte`, `prima`, `facie`, `rupees`, `lakh`, `lakhs`, `crore`, `crores`, `thousand`, `hundred`) to `LOWER_COMMON`, or require a name cue before accepting a two-word lower-case candidate.

2. MEDIUM — The new PAN-like pattern hides legal words, dates and case/diary references.
File: `packages/core/src/masking.ts:1311` (`PAN_LIKE`), used at `:1349-1353`.
Exact input: a document answer or fact containing `Order 2024 A`, `Entry 1234 A`, `Diary 1234 A`, `Rules 2024 A`, or `dated 2024 a`.
What happens: each whole string is matched as a PAN-like run and becomes a `[[PARTY_n]]` token in the outgoing body (`Dated 2024 A` -> `[[PARTY_2]]`, `Order 2024 A` -> `[[PARTY_2]]`). CONFIRMED by the same local probe.
What should happen: legal words, dates and case/diary numbers stay in clear; only real PAN-shaped codes are hidden.
One-line fix: reject a `PAN_LIKE` match when its first five letters form a legal/common word (Order, Dated, Diary, Entry, Rules, Under, etc.) or when the four digits are a year (1900-2099), or require the 5-letter group and final letter to be contiguous/uppercase for spaced forms.

3. MEDIUM — `PHONE_CUE` overrides the legal-number guard, so numbers after "Case No." / "Section No." are hidden.
File: `packages/core/src/masking.ts:1286-1293` (`legalNumberAt`).
Exact input: `Case No. 1234567890` or `Section No. 1234567890` in a document answer/fact.
What happens: `PHONE_CUE` matches `No.` at line 1292 and returns `false` before `LEGAL_NUMBER_CUE` is tested, so the digits become `[[PARTY_2]]` (`Case No. [[PARTY_2]]`). CONFIRMED by local probe.
What should happen: case numbers and section numbers stay in clear; a phone word should win only when it is a real phone cue, not every bare `No.` / `number`.
One-line fix: test `AMOUNT_CUE` / `LEGAL_NUMBER_CUE` before `PHONE_CUE` (or narrow `PHONE_CUE` to phone/mobile/call/contact + `no.`/`number`), and add `cases?`, `fir`, `petition`, `appeal`, `suit`, `complaint`, `diary` to `LEGAL_NUMBER_CUE`.

4. MEDIUM — Unregistered single-word and lower-case names in document answers still reach the relay unmasked.
Files: `apps/web/src/drafting/docAnswerNames.ts:31-39`, `packages/core/src/masking.ts:1467-1477,1529`.
Exact input: document answer `The heir is Ramesh today.` or `the heir is zorvax quillby today.`
What happens: `suggestNames` still drops any capitalised run with fewer than two words (`masking.ts:1529`), and `suggestLowercaseNames` only fires on a whole-answer lower-case run or after a limited cue list that does not include "is"; the outgoing body contains `Ramesh` / `zorvax quillby` in clear. `apps/web/src/drafting/docAnswers.privacyHostile.test.ts:399-408` records this as an accepted limit. CONFIRMED by local probe and by that test.
What should happen: no personal name reaches the relay; a single-word capitalised token or a lower-case name after an ordinary introducer should be hidden or offered in the send preview for an explicit hiding tick.
One-line fix: for document answers/facts, accept a single capitalised non-common word as a candidate and let `lowerNameRuns` use leading-name detection after `is`/`are` as well as after the cue list (or surface unresolved candidates in the preview before send).

What was checked and correct
- Masking/request-reply: the new email, bracketed-phone, +91/0-prefix, PAN, Aadhaar-like and Hindi-digit phone paths hide in the outgoing request and unmask whole (including repeated tokens and multiple paragraphs); `masking.f8.legal.test.ts`, `docAnswerNames.contacts.test.ts`, `docAnswerNames.legal.test.ts`, `docAnswers.privacyHostile.test.ts` passed (197 tests across 10 files, 2 expected `it.fails` for the known Devanagari zero-width/line-break name leak). A local probe confirmed Hindi phone `९८७६५ ४३२१०` masks and unmasks back to the same spelling. Section lists (`65/66/67/72/79`), ordinary dates, `Rs. 1,50,000`, `INR 8000000000`, `60000000.00` and `Section 151 CPC` stay in clear in the tested forms.
- PDF planning: one joined PDF puts main first then all annexures in shared/index order (appeal ticked impugned first) then other principal papers; one-per-application keeps each packet contiguous with its principal paper first; page counts, first pages, bookmarks and per-application limits match; switching modes loses or doubles no annexure; paper-only application add/remove and saved-settings parsing work; orphan annexure output is blocked by the new check and by the panel; ticked impugned order outside the appeal packet is blocked in split mode only. `pdfJoinApplications.test.ts`, `pdfJoinChecks.test.ts`, `pdfJoinPlan.hostile.test.ts` passed. `planFiling` now accepts the document id and index/panel share `orderedAnnexures`/`listedAnnexures`.
- Export gate/printed texts: `impugnedOrderGaps` now requires the ticked annexure to be attached and not reported `not_attached`; `printedTexts.ts:237-258` adds the filed-under provision and stay-title lines while stripping known template placeholders; `printedTexts.filedStay.test.ts` and `impugnedAnnexure.test.ts` passed.
- Margins: per-document newest-write rule in `MatterWorkspace.tsx:1272-1283,1572-1598` behaves as specified; `MatterWorkspace.marginError.test.tsx` passed (6 tests).
- Counter affidavit: continuous `counter_affidavit` group for preliminary submissions and para-wise reply with verification on its own run, cross-references and old typed verification preserved; `counterAffidavitNumbering.test.ts` and `affidavitVerification.test.ts` passed.
- Old drafts/settings: old filing settings without `paperApplications` parse cleanly; old counter-affidavit draft loads; old appeal without tick still blocks as before (`impugnedAnnexure.test.ts`).

What was not checked
- I did not run the full suite, `tsc`, eslint, build, `scripts/privacy-check.mjs` or Playwright e2e; I ran only the focused vitest files named above plus a scratch probe that was deleted. I did not run the `PdfJoinPanel` component test files (read them and the panel code; core plan/check tests passed).
- I did not open Word or inspect rendered `.docx` XML, PDF page images, bookmarks or page-number output after `joinPdfs`; PDF checks were by reading `pdfJoin.ts`/`pdfJoinPlan.ts`/`pdfJoinChecks.ts` and the unit tests.
- I did not exercise the relay, Google Drive sync or backups; the diff did not change the relay.
