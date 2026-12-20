# Recheck: n21/p7-summary-focus (DeepSeek)

Read-only recheck in a fresh clone at `~/projects/rc-p7`. Read `reviews-n21/review-sol-n21.md` and `reviews-n21/review-ds-n21-b.md`, then the four `Fix review` commits on `origin/n21/p7-summary-focus` (`e6e386e`, `0f931b1`, `13fc061`, `ac3e2f7`) against the branch tip. Static review only: no dependencies installed and no test suite executed.

## Earlier HIGH / MEDIUM findings

1. **HIGH — `apps/web/src/reading/readingClient.ts:154` (review-sol-n21.md #1): focus took only `maskQuestion(...).text` and checked only `findUnmasked`, ignoring doubtful words, visible name parts and phone/Aadhaar warnings; the panel preview showed only `.text`.**
   **FIXED.**
   - New `apps/web/src/reading/focusMask.ts:35-47` runs `maskQuestion`, then computes `visibleNameParts(...)` (`:37`), `previewMask(...).warnings` (`:38`) and `findUnmasked(...)` (`:39`), returning masked text, doubtful, visibleParts, warnings, unmaskedHits and masked-length `tooLong` (`:40-46`).
   - `apps/web/src/reading/readingClient.ts:157-160` now consumes that full `maskFocus` result (refuses `unmaskedHits` at `:158` and `tooLong` at `:159`); the exact same result is used in the preview at `apps/web/src/features/reading/ReadingPanel.tsx:343-358`.
   - The panel displays focus doubtful words (`ReadingPanel.tsx:735-739`), visible name parts (`:740-744`) and phone/Aadhaar-like warnings (`:745-753`), and folds focus warnings into the same `useChecked` tick as page surnames/number warnings: `ReadingPanel.tsx:359,362-364` (`focusWarned` makes `checked` non-null) and `canConfirm` waits on `!checked.waits` at `:366-367`.
   - Focus unmasked hits are also included in the warning banner and block Confirm: `ReadingPanel.tsx:360-361,705-706`.
   - Snapshot/preview and retry now include the full focus result: `apps/web/src/app/useReading.ts:475-494` and `ReadingPanel.tsx:362-364`. Tests: `ReadingPanel.focus.test.tsx` (shared surname "Kumar", visible part, phone and Aadhaar warnings, tick required, confirm disabled until tick) and `readingClient.focus.test.ts` (shared surname, doc-hidden word).

2. **MEDIUM — `apps/web/src/reading/readingClient.ts:153` (review-sol-n21.md #2): length checked on raw focus before masking, so a ≤300-char focus could exceed 300 after masking and be refused by the relay after approval.**
   **FIXED.**
   - `apps/web/src/reading/focusMask.ts:46` computes `tooLong` on the masked text (`question.text.length > MAX_FOCUS_CHARS`); `readingClient.ts:156,159` refuses with `focus_too_long` before `askApproval` (`:168`), so nothing is sent or approved.
   - Panel mirrors it: `ReadingPanel.tsx:358` (`focusTooLong`), `:366-367` (blocks `canConfirm`), `:728-730` (shows `reading.error.focus_too_long`).
   - Relay compares the trimmed length (`apps/relay/src/routes/reading.ts:145-146`). Tests: `readingClient.focus.test.ts` (295-char focus with 3-letter "Ram" expanding past 300 refused before approve/post not called) and `ReadingPanel.focus.test.tsx` (same case disables Confirm).

3. **MEDIUM — `apps/web/src/features/reading/ReadingPanel.tsx:339` (review-sol-n21.md #3): focus absent from approval snapshot (`checked` / `runSnapshot`) and `canConfirm` did not validate focus.**
   **FIXED.**
   - `ReadingPanel.tsx:362-364` puts `focusText`, `shownFocus`, `focusDoubtful`, `focusVisible`, `focusWarnings` into the ticked `checked` snapshot; `:366-367` blocks Confirm on `focusTooLong`, `stillUnmasked` (now includes focus hits at `:360-361`) and `checked.waits`.
   - `useReading.ts:475-494` adds the focus's masked text, doubtful, visible parts, warnings, unmasked hits and `tooLong` to `runSnapshot`; `:539-543` ties that snapshot to `approved`/`ticked`/`lastAction`, and `:744-748` includes `last.focus` in retry verification/re-send. `useReading.focus.test.tsx` covers retry re-preview on changed focus warning and same-focus resend.

4. **MEDIUM — `apps/web/src/reading/readingClient.ts:153-154` / `apps/relay/src/routes/reading.ts:146` (review-ds-n21-b.md #1): 300-char cap checked on raw focus before masking.**
   **FIXED.** Same fix as #2 above: masked length checked at `readingClient.ts:159` and `focusMask.ts:46`, mirrored in `ReadingPanel.tsx:358,366-367`, relay trims before comparing at `reading.ts:145-146`, with the near-limit masked-overflow tests in `readingClient.focus.test.ts` and `ReadingPanel.focus.test.tsx`.

## Earlier LOW findings (spot-checked)

- **review-sol-n21.md #4 LOW — relay untrimmed length (`reading.ts:146`): FIXED.** `apps/relay/src/routes/reading.ts:145-146` compares `trimmed.length`; `reading.focus.test.ts` has a space-padded 300-char acceptance test.
- **review-sol-n21.md #5 LOW — test gaps: FIXED.** `readingClient.focus.test.ts` adds shared-surname, post-mask overflow, doc-hidden word; `ReadingPanel.focus.test.tsx` adds shared surname + number warnings + tick and masked-overflow; `useReading.focus.test.tsx` adds snapshot/retry.
- **review-ds-n21-b.md #2 LOW — focus missing from preview stamp: FIXED.** `ReadingPanel.tsx:362-364` includes `focusText`/masked focus in `checked`, and editing focus after Preview drops the shown preview (`:591-595`).
- **review-ds-n21-b.md #3 LOW — spaces/control-only focus and Cancel-clears-focus tests: FIXED.** Both cases are now in `ReadingPanel.focus.test.tsx` (`leaves out a focus made only of spaces...`, `clears the focus on Cancel`).

## New HIGH bugs introduced by the fixes

None found.

One new non-HIGH regression noted while tracing the snapshot change:

- **New MEDIUM/LOW (behaviour regression, safe side) — `apps/web/src/app/useReading.ts:539,583` with `:505,706,720`.** `approved` is computed by `runSnapshot(..., focus)` (`:539`), which when a focus is present wraps the document signature together with the focus signature (`:488-489`). That combined value is stored as `currentDoc.current.approved` (`:583`). Later `snapshotFor` compares `current.signature === live.approved` (`:505`), but `current.signature` comes from `snapshotDocument` via `documentSnapshotWith` (`:219-227`, document-only) and never includes the focus. For every completed summary run that had a focus, `stillApproved` is therefore false on the first follow-up question, `pages` is returned as unapproved (`:506`), and `onAsk` opens the question preview/tick (`:720`) even when the pages and register are unchanged. It only forces a needless re-preview/re-tick (after one follow-up `askNow` resets `approved` to the document-only signature at `:652`); no leak and no data loss. Fix: store the document-only `main.signature` in `LiveReading.approved` (keep the focus only in `lastAction.ticked`), or compare the document part only.
