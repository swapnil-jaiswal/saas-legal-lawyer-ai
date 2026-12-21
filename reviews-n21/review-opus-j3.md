Model: Claude Opus (claude-opus-5-5, Anthropic), run via Hermes CLI.

# Arzi n21/join-3 — release review

Clone: ~/arzi-build/r21/opus-j3 (git@github.com remote, detached at origin/n21/join-3 191deab; nothing committed or pushed).
Diff: git diff origin/main...origin/n21/join-3 (267 files, +17997/-404).
Verification run: npm ci; tsc --noEmit for core, web, relay (all clean); vitest run (full suite, completed: 19 failed / 15,741 passed); targeted reads of the files cited below.

## Verdict: CHANGES NEEDED

The privacy paths are sound, and most of the join-2 blockers are fixed. Release is still blocked by a red suite and
by two correctness bugs: a margin override that is reported as dropped is still printed, and appeal drafts saved
before this release now print without their non-impugned annexures.

## Known open items: what I found

- Law-report reordering destroys other citation text: REFUTED. reportOrder.ts:55-70 now swaps only the citation spans
  in place and keeps every separator and word. The p9 fixes are merged (p9 tip c8e6744 is an ancestor).
- Backup import writes settings before the restore succeeds: PARTLY CONFIRMED. The report order is fixed
  (App.tsx:929, written only when isOpen && failed===0). The defect settings are NOT fixed (App.tsx:915). See finding 3.
- Delhi stay title prints {{bench}}: REFUTED in the shipped template. court-delhi-hc.v1.json:229-237 holds
  "IN THE HIGH COURT OF DELHI AT NEW DELHI" / "C.M. Application No. {{application_number}}", with no {{bench}}. The
  editor still offers {{bench}} as a helper (finding 7).
- Stale goldens: hiddenWords V15_DOC_SHA is CONFIRMED red (hiddenWords.test.ts:331/342, because template revision 2
  became 3). The exportGate.doctypes appeals failure is REFUTED: it did not fail in this run. There are new red tests
  as well (Test state).

## Privacy, XSS: no leak found

- Focus: the client masks it with the document's map and refuses an unmasked hit or a post-mask overflow
  (readingClient.ts:167-176, focusMask.ts). The focus is part of the ticked snapshot (useReading.ts runSnapshot), and
  the relay accepts it only on a summary or a summary join (relay reading.ts:140-166). Join part results are
  re-masked with maskDeep and re-checked by holdsName before they are forwarded.
- Manual citation: only the SHA-256 of the passage is stored (manualCitation.ts:86-93). ManualConfirmForm keeps the
  passage in component state only: no storage, no fetch. sourceUrl is validated as https with no credentials and no
  control characters on write and on read, then rendered as a React href with rel=noopener noreferrer
  (AuthoritiesPanel.tsx:605).
- No dangerouslySetInnerHTML or innerHTML anywhere in apps/web/src.

## Findings

1. HIGH — The release branch is red. The full suite was still running at the cut-off; failures seen so far:
   - packages/core/src/hiddenWords.test.ts:342: V15_DOC_SHA is stale (template revision 3).
   - packages/core/src/stayTitle.test.ts:142-147: i18n-areas/stay_title.ts:53-55 says an unknown token "will print as
     a blank line", but parts.ts prints `__________` inline and the test expects "underscore". The copy is wrong, not
     only the test: the advocate is told the whole line disappears.
   - apps/web/src/export/docxLayout.check.test.ts (10 of 20 fail): "stay / *: keepLines on the signature block and
     nowhere else: expected 9 to be 6". "Verification on every affidavit" gave the stay a second kept block. Re-derive
     the expectation from the new layout (or confirm the extra keepLines are intended and only on the
     verification/signature blocks), then re-check the stay golden.
   - apps/web/src/app/MatterWorkspace.doctypes.test.tsx: "a notice ... downloaded file" and "an appeal ... downloaded
     file" fail. Most likely the new filed_under_missing and appeal_particulars blocks are not answered in these flows.
     Have the tests fill Filed under and court fee through the panels; do not weaken the gate.
   - Also failing, not yet diagnosed: apps/web/src/app/useExport.test.tsx (2 of 13),
     apps/web/src/features/export/PdfJoinPanel.fx5.test.tsx (2 of 7) and
     apps/web/src/app/MatterWorkspace.dictationRevealClose.test.tsx (1 of 4; this may be a known flake, check
     flakes.txt).
   Fix: update or justify each one, re-run `npm test` to completion, then release.

2. MEDIUM — A margin override reported as dropped is still printed. apps/web/src/app/useExport.ts:192-194 computes
   overrideDropped and line 210 tells the advocate the margins were dropped. But line 309 still passes
   `margins: overrideToMm(marginOverride)` to the build, and docxXml.ts:577-579 prefers doc.margins over the template.
   With 3.15 in on each side (margins.ts:12) the A4 text width goes below the 60 mm minimum, and can go negative. The
   file then disagrees with its own page note. This was join-2 finding 6 and is still unfixed.
   Fix: `...(marginOverride === null || applied?.overrideDropped ? {} : { margins: overrideToMm(marginOverride) })`,
   and add a test that a dropped override builds a CaseDocument with no `margins`.

3. MEDIUM — A backup restore overwrites this device's own defect checks before the drafts are restored, whatever the
   outcome. App.tsx:915 calls saveDefectSettings(payload.defectChecks) before restoreBackup (917), and the store
   replaces the settings wholesale (defectSettingsStore.ts:64-68). A partial or failed restore, or an older backup,
   silently replaces own registry checks that were written later. The report order on the next lines is already
   guarded.
   Fix: move it next to writeReportOrder, under `isOpen(store) && outcome.failed === 0`. Better still, merge own checks
   by id rather than replacing them. Add a failed-restore test like the report-order one.

4. MEDIUM — Old appeal drafts do not load unchanged: non-impugned annexures silently leave the filed appeal.
   indexPlan.ts:18-23 (listedAnnexures), used by buildIndexPlan:100 and printedTexts.ts:239, keeps only annexures
   whose description reads as the impugned order or decree (appeals.ts:262-280). Appeals already existed on main, and
   main listed every annexure. The gate only warns (exportGate.ts:386-401, `annexures: warn`). Consequences:
   - An appeal saved with "Certified copy of the order dated ..." or "Copy of plaint" downloads without them in the
     index and printed texts.
   - PDF join still joins every annexure PDF, so the index no longer matches the joined PDF.
   Fix: list every annexure, with the impugned one first, and warn only when no impugned annexure is found. If
   restriction is a lawyer requirement, let the advocate mark the impugned annexure explicitly and apply the same
   filter in planFiling/pdfJoin so the index and the PDF agree.

5. LOW — Self-checks on some old citations lapse. citations.ts:507-519 (normalizeCitation) now rewrites lower-case
   "livelaw" and spaced or lower-case neutral citations. selfCheck.ts:309 stores sha256(normalizeCitation(citation)),
   so a stored self-check for e.g. "2023 : ahc-lko : 1234" no longer matches and the gate re-blocks that citation. The
   advocate can re-check, so nothing is blocked with no way out, but the lapse is unexplained.
   Fix: when matching, accept a fingerprint whose citationHash equals the pre-change normalisation; or list this in
   the release notes.

6. LOW — "Try again" after a failed focused summary resends the previously ticked focus even if the advocate edited
   it (useReading.ts:787, `focus = last.focus`; the ReadingSelection published by the panel has no focus field). This
   is safe (only ticked text is sent), but the screen and the request disagree.
   Fix: add focus to ReadingSelection and to the `unchanged` comparison.

7. LOW — The stay title editor offers {{bench}} and {{court}} as helpers on every court
   (stayTitle.ts:44-52, STAY_TITLE_PLACEHOLDERS). On a Delhi draft {{bench}} has no value and prints as
   `__________`.
   Fix: filter the helper list to tokens the draft's template can fill, or flag {{bench}} as blank on Delhi.

8. LOW — One malformed fieldValues entry drops all of them. matterOps.ts:574 reuses parseDateValues, which returns
   null for the whole map on one non-string value (460-467), so a damaged entry loses the court fee and the appeal
   re-blocks.
   Fix: drop bad entries one by one, as parseDocAnswers does.

9. LOW — With onePerApplication, an annexure with no stored application joins the MAIN_PART_KEY group
   (pdfJoin.ts applicationOfPart, pdfJoinPlan.ts applicationOf). When the main part itself belongs to another
   application (e.g. the stay document), those annexures become a PDF with no main document. The plan and the files
   agree, so nothing is wrong between them.
   Fix: let an unassigned annexure inherit the main part's application on both sides, or have the panel always write
   an explicit application.

## Merge check

The four branches join-2 merged before their fixes now merge at their tips: n21/p9-report-order c8e6744,
l2/q15-annexure-application-ui 206ed47, l2/q14-doc-questions-ui 43d29ac and l2/q11-delhi-template 4a02ddc are all
ancestors of join-3. join-2's export-gate deadlocks are fixed:
- filedUnderAnswer reads docAnswers (filedUnder.ts:22).
- DocQuestionsPanel is rendered for every definition (MatterWorkspace.tsx:2342), and FILED_UNDER has
  interviewKey null.
- AppealParticularsPanel writes fieldValues (MatterWorkspace.tsx:1494, 2367).
- The stay asks no filed_under, so old petition drafts keep exporting their stay.

## Test state

tsc: clean for core, web and relay. vitest (complete run, exit code 1): 7 of 912 test files fail, 19 of 15,760 tests
fail. Every failing file is listed in finding 1. Log: ~/arzi-build/r21/opus-j3.test.log.
