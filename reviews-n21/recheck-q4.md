# Recheck: l2/q4-pdf-split (DeepSeek)

Read-only recheck in a fresh clone at `~/projects/rc-q4`. Compared `origin/main...origin/l2/q4-pdf-split` and the four `Fix review` commits on the branch (`498af51`, `864af21`, `787551c`, `a686fbc`). Static review only: no dependencies installed and no test suite executed.

## Earlier HIGH / MEDIUM findings

1. **HIGH — `packages/core/src/matterOps.ts:291` (review-sol-n21.md #1): `Annexure.application` dropped by `parseAnnexures`, and no advocate-facing control writes it.**
   **FIXED (persistence and round-trip) / DEFERRED (UI control).**
   - `packages/core/src/matterOps.ts:291,299` now reads `application` as a trimmed string and re-emits it on the parsed annexure when non-blank, so load/save no longer drops it. `apps/web/src/features/export/PdfJoinPanel.tsx:318` already passes it into the filing row.
   - Round-trip coverage added at `packages/core/src/matterOps.annexureApplication.test.ts:15-37` (kept, absent, blank, and JSON save/load/save).
   - The advocate-facing control to set the application on an annexure is **DEFERRED** to branch `l2/q15-annexure-application-ui`, as instructed. Until that branch lands, an annexure can only get the value from stored data or another writer, so the UI path for the feature is still incomplete by design.

2. **MEDIUM — `packages/core/src/pdfJoinChecks.ts:185` (review-sol-n21.md #2): size limit compared total bytes in one-per-application mode.**
   **FIXED.**
   - `packages/core/src/pdfJoinChecks.ts:186-201` now, when `plan.settings.onePerApplication === true`, groups `plan.rows` by trimmed `application` (blank -> `MAIN_PART_KEY`), sums each group's bytes, and blocks only if a group's input bytes exceed the limit. Whole-filing modes still compare `totalBytes`. The grouping matches `packages/core/src/pdfJoinPlan.ts:258-276` and `apps/web/src/export/pdfJoin.ts:229-232,322-328`.
   - Test `packages/core/src/pdfJoinChecks.test.ts:95-119` covers split total over limit but each group under (pass), whole-filing total over (block), and one group over (block). Actual output overhead remains checked by `finishedOverLimit` at `apps/web/src/features/export/PdfJoinPanel.tsx:730`.

3. **MEDIUM — `apps/web/src/features/export/PdfJoinPanel.tsx:730-737` (review-ds-n21-b.md #1): over-limit file misnamed in one-per-application mode.**
   **FIXED.**
   - `apps/web/src/features/export/PdfJoinPanel.tsx:733-741` now names each over-limit entry from `outputs[entry.index]?.fileName` when present, falling back only for a missing/blank name. The output index is the split group index in one-per-application mode and the part index in per-part mode, so the shown name belongs to the file that is actually over.
   - Test `apps/web/src/features/export/PdfJoinPanel.applications.test.tsx:82-104` asserts the second split file's name is shown and the first is not, with no save called.

## New HIGH bugs introduced by the fixes

None found.
