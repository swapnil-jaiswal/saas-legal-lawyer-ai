# Review 2, web (l2/review2-web)

Reviewed `git diff origin/main 79b399df -- apps/web/src apps/relay/src` (79b399df is the tip of origin/l2/next-refresh; apps/relay/src has no changes in the range).

Draft in progress; findings below are being verified with throwaway tests outside the repo.

## Findings

### 1. HIGH - Download can save the wrong document after switching between petition and stay while a margin save is running
File: `apps/web/src/app/MatterWorkspace.tsx:1671-1697` (requestExport) and `:1623-1627` / `:1782` (wake effect and rawOnExportRef).
Input: petition document shown with a margin edit still saving (`pendingMarginByDoc['petition']` pending); press Download (requestExport captures `documentId='petition'`), then switch the document tab to stay before the save settles.
What happens: after the awaited promise, `requestExport` only bumps `marginExportTick`; the effect calls `rawOnExportRef.current?.()`, which is the newest render's `rawExporter.onExport` for the CURRENT document (`stay`). The stay file is downloaded while the advocate asked for the petition file; the captured `documentId` is only used to find the promise.
What should happen: the export that runs must be the one for the document captured when Download was pressed (compile the export action per document / keep the onExport for `documentId`), or the click must be refused when the document cannot be proven unchanged.
Fix: capture the export callback for the document with the request (e.g. store `{documentId, run}` in a ref keyed by document and call that, not `rawOnExportRef.current`).

### 2. MEDIUM - Repair link for "Required answers" and "Filed under" leaves focus on the Brief step heading on a laptop
File: `apps/web/src/features/export/ExportChecks.tsx:238-269` (focusQuestion) with `apps/web/src/features/entry/EntrySteps.tsx:177-212` and `apps/web/src/app/MatterWorkspace.tsx:1172-1187` (onExportRepair returns before setting the step/reveal for fold-less entry repairs).
Input: laptop width (wide), Brief last on Court and counsel; injunction draft with an empty required Court answer; press the repair link under Required answers. (Same for Filed under.)
What happens: focusQuestion clicks the Questions rail row to make the pane visible; EntrySteps reacts to the step change by moving focus to `#step-questions-heading`, so after the repair the active element is the H2 heading, never the empty textarea. On a phone the fold path focuses the field correctly.
What should happen: focus lands on the first empty required answer / Filed under field on both laptop and phone, in English and Hindi.
Fix: in `focusQuestion`, after making the pane current, wait for the step reveal to finish and focus the field last (or have `onExportRepair` set step 'questions' and pass a reveal target that EntrySteps focuses after its heading move).

