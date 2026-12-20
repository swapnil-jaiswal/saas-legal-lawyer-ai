# Recheck: n21/p9-report-order (DeepSeek)

Read-only recheck in a fresh clone at `~/projects/rc-p9`. Read the earlier review `reviews-n21/review-ds-p9.md` and the six `Fix review` commits on `origin/n21/p9-report-order` (`177b5d6`, `9a27174`, `7eeda58`, `7c268f8`, `00684cf`, `d8b7fa8`), then the branch tip `d8b7fa8`. No code was changed. Typecheck is clean; the five targeted test files pass (89 tests) and the full `packages/core` suite passes (201 files, 6442 tests).

## Earlier HIGH / MEDIUM findings

1. **MEDIUM — `packages/core/src/reportOrder.ts:55-70` (`orderCitationText`, review #1): reordering dropped prose, separators and surrounding punctuation.**
   **FIXED.** `orderCitationText` now computes the sorted citation list and rewrites only the matched spans in place, copying every untouched gap with `text.slice(cursor, span.start)` and appending `text.slice(cursor)` at `:62-69`; nothing between or around citations is discarded. Tests at `packages/core/src/reportOrder.test.ts` cover prose around citations (`Relied on ... and ... .`), a parenthetical between them, and different separators (`keeps the prose, gaps and suffix around reordered citations`, `reorders citations in place across different separators`).

2. **MEDIUM — `apps/web/src/features/settings/reportOrderStore.ts:20-46` (review #2): a refused storage write lost the chosen order for the page and reverted mounted hooks to the default.**
   **FIXED.** A module-level `pageOrder` fallback (`:20`) is returned first by `readReportOrder` (`:23`). `writeReportOrder` sets it when storage is absent (`:36-37`) or when `setItem` throws (`:42-45`), and clears it only after a successful write (`:40-41`), so the `arzi:reportOrder` dispatch at `:48` makes every mounted `useReportOrder` listener read the new order. Tests in `apps/web/src/features/settings/reportOrderStore.test.ts` cover both a throwing `setItem` with two mounted hooks and a throwing `localStorage` getter (`keeps the chosen order for the page and propagates it to mounted hooks`, `keeps the chosen order when localStorage is unavailable`).

3. **MEDIUM — `apps/web/src/app/App.tsx:908-930` (review #3): `importBackup` wrote the imported report order before restore, without re-checking the account, and even on a failed or partial restore.**
   **FIXED.** The settings write is gone from immediately after decrypt. `isOpen(store)` is checked after decryption (`:911`), and the imported order is written only after `restoreBackup` and `reload`, guarded by `isOpen(store) && outcome.failed === 0 && payload.settings?.reportOrder !== undefined` (`:925-927`). A partial or failed restore therefore leaves the device order untouched and shows the partial-restore notice (`:930`). Tests in `apps/web/src/app/App.reportOrderBackup.test.tsx` cover export carrying settings, import restoring them, an older backup without settings leaving the current order alone, and a failed draft restore leaving the order unchanged.

## Earlier LOW findings (spot-checked)

- **LOW — `packages/core/src/citations.ts:132-149` (review #4): trailing neutral bench absorbed punctuation and digits.**
  **FIXED.** `NEUTRAL_BENCH` and both trailing-bench forms now require `[A-Z]{1,6}` (`:132,146,148`), the trailing form is limited to a dash with optional spacing or the unspaced colon form (`:136-137`), and `NEUTRAL_CANONICAL` mirrors it (`:148`). Tests in `packages/core/src/citations.reports.test.ts` assert `: 5` and ` - 2024` are not swallowed while bench codes joined by dash or colon still match and normalize.
- **LOW — `packages/core/src/citations.ts:543-565` (`citationReport`, review #5): parallel citations were classified by fixed precedence instead of position.**
  **FIXED.** `reportOfKey` is split out (`:543-555`), and `citationReport` classifies a field with two or more found citations by its first citation (`:556-565`). Tests cover SCC/AIR and SCC/neutral in both orders, plus `orderCitations` ranking by the first report in `packages/core/src/reportOrder.test.ts`.
- **LOW — tests (review #6): no Settings-screen reachability or live propagation test.**
  **FIXED.** `apps/web/src/app/App.reportOrderScreen.test.tsx` opens Drafts, views the Authorities tab, goes to Settings, moves SCC OnLine up, returns, and asserts the authority citation order changed in the list. Export/import wiring is covered by `App.reportOrderBackup.test.tsx`.

## New HIGH bugs introduced by the fixes

None found.

One non-HIGH observation while tracing the `citationReport` change: when a field carries two or more citations and the first names no report on the known list (for example a MANU id followed by an AIR citation), `citationReport` at `citations.ts:563` returns `null` because it looks only at the first citation, whereas the old whole-key check would have matched the later known report. It only affects ranking of that authority (unknown goes after known reports); no data loss, privacy or export-gate change. A follow-up could classify by the first citation that names a known report.
