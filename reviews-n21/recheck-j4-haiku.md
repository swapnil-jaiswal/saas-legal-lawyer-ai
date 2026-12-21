# Arzi n21/join-4: recheck of join-3 findings (Opus #1-9, Sol #1-15)

Reviewer: Haiku recheck, read-only. Clone: ~/arzi-build/r21/haiku-recheck-j4 (detached from join-4 diff reading; this file is the only commit).
Diff read: git diff origin/n21/join-3...origin/n21/join-4 (103 files). Line numbers are join-4 hunk positions, approximate where noted.
Not run: npm ci, vitest, tsc, Playwright, the CI privacy history scan, and Word output. Every "test" claim below is NOT VERIFIED.
Sol #3 (stay "Filed under") excluded: parked by the user.

## Status table

| Finding | Status | Evidence (join-4) |
|---|---|---|
| Opus 1 red suite | NOT VERIFIED | Commit 4532728 "align stale expectations" touches tests; suite not re-run. Stay-title copy fixed (i18n-areas/stay_title.ts:54-55, commit 9ebe578). |
| Opus 2 / Sol 5 margin override still printed | FIXED | useExport.ts ~204-211 effectiveMargins (null when applied.overrideDropped), passed to build ~315; docxXml.ts pageMargins(doc,t,spec) ~576-592 rejects sides outside room rule and falls back to template. |
| Opus 3 / Sol 13 defect checks overwritten by failed restore | FIXED (merge-by-id not done) | App.tsx ~913-930: saveDefectSettings and writeReportOrder both inside isOpen(store) && outcome.failed === 0. backup.ts ~145-155: damaged optional settings dropped per field. |
| Opus 4 / Sol 4 appeal annexures not listed | FIXED (see new HIGH 1) | indexPlan.ts ~17-30 listedAnnexures lists all, ticked impugned first; exportGate.ts impugnedOrderGaps blocks until ticked (way out: AnnexureList.tsx tick box); PdfJoinPanel.tsx ordered uses listedAnnexures. |
| Opus 5 selfCheck lapses after citation normalisation | FIXED | selfCheck.ts legacyCitationHash (~309-322), selfCheckState accepts legacy hash; citations.ts legacyNormalizeCitation. |
| Opus 6 / Sol 10 retry sends stale focus | FIXED (Sol: pending/failed status not included) | useReading.ts ~787-799: focus taken from the panel now; unchanged requires same focus, else snapshot null and panel reopens. ReadingPanel.tsx ~302-309 publishes focus. |
| Opus 7 stay title offers {{bench}} | FIXED | stayTitle.ts stayTitlePlaceholdersFor (~120); wired MatterWorkspace.tsx ~2749; StayTitleEditor placeholders prop. |
| Opus 8 one bad fieldValues entry drops all | FIXED | matterOps.ts parseFieldValues (~471-484), per-entry. |
| Opus 9 unassigned annexure joins main group | PARTLY, and it caused new HIGH 1 | pdfJoinPlan.ts planFiling annexure row now `application: mainApplication` (~286-292): inherits main for all annexures, not only unset ones. |
| Sol 1 CI privacy history scan fails | NOT VERIFIED | No code change addresses it. CI runs `npm run privacy -- --history` (ci.yml ~34). Scan not run here. |
| Sol 2 interim relief verification not linked | PARTLY | applications.ts INTERIM_LAYOUT verification now `closes: 'application_affidavit'` (~89). Gate does not add a block for a nonempty affidavit missing its clause; evidence affidavit facts/documents scope unchanged (pleadings.ts, buildDocument.ts not in diff). |
| Sol 3 | parked | - |
| Sol 6 CI test failures | NOT VERIFIED | Commit 4532728 and others claim alignment; tests not run. |
| Sol 7 margins shared by petition and stay | FIXED | MatterWorkspace.tsx ~1258-1265 marginsForDocument; ~1526-1533 withDocumentMargins; marginWriter.ts write(documentId, next); sync.ts EDITABLE_FIELDS includes marginsByDoc. Reload/XML test not verified. |
| Sol 8 court fee drops spaces while typing | FIXED | AppealParticularsPanel.tsx value={row.typed}; appeals.ts typed vs trimmed; matterOps.ts parseFieldValues keeps raw text. |
| Sol 9 abatement caption and drafting answers | PARTLY | buildDocument.ts headingTitle uses variantHeadingFor (~430) and documentTitleFor (~789); useDrafting.ts ~378 adds docAnswerLines to the request. Word XML not checked. |
| Sol 11 report sorting moves citations onto prose | FIXED | reportOrder.ts orderCitationText (~51-85): returns text unchanged unless one pure run of parallel citations (PARALLEL_GAP, RUN_EDGE). Parenthetical tests not verified. |
| Sol 12 PDF packet, principal-paper slots, condonation | PARTLY | Condonation offered for appeals: filingApplications.ts applicationIdsFor (~22-27). Not done: explicit principal-paper slots, validation of one principal paper per packet, group name in filename. |
| Sol 13 backup restore | FIXED | see Opus 3. |
| Sol 14 quote length on raw wire text | FIXED (token cut not checked) | readingResult.ts readWireRefQuote (~106-115) raw cap; readPoint cut at MAX_WIRE_QUOTE_CHARS. The raw cap cut can still split a [[PARTY_n]] token at the boundary. Not checked. |
| Sol 15 manual confirmation covers parallel citation | FIXED | exportGate.ts manualAuthorityIds / manualCitationCover (~211-232); useAuthorities.ts ~983-990 and ~1100-1110 use the same helpers; ~1733-1742 heldElsewhere check on save. |

## New HIGH bugs introduced by the fixes

1. HIGH: annexures assigned to another application are filed in the main PDF. Evidence: pdfJoinPlan.ts planFiling annexure row sets `application: mainApplication` for every annexure (~286-292). PdfJoinPanel.tsx ~800 builds join parts from plan rows, and pdfJoin.ts applicationOfPart (~229-232, grouping ~319-324) then puts the annexure in the main group. The advocate's explicit choice (for example condonation or stay) is lost, and the warning at PdfJoinPanel.tsx ~1026 lists those annexures as "unassigned" even though they are assigned. Fix: inherit the main application only when storedApplicationFor(annexure.application, docType) is undefined; list only those in plan.unassigned. Add a test with an annexure explicitly assigned to a second application.

## Checked and not a HIGH

- Old appeal drafts: load, but export is blocked (impugned_order_missing) until the advocate ticks the impugned annexure. There is a way out (the tick box in AnnexureList). A draft with zero annexures needs one added first.
- Drafting answers (useDrafting.ts ~378): free-text question and answer lines now go to the relay request. The request passes through the existing mask guard (useDrafting.ts comment ~196, requestOf). I did not confirm the guard covers these lines. Worth a targeted check, not a confirmed leak.

## Open items

- Run npm ci, tsc, vitest (the 19 red tests in Opus 1 and the Sol 6 list), and the CI privacy history scan on join-4 before release.
- Sol 2: add a gate block for a nonempty affidavit with no closing clause.
- Sol 12: principal-paper slots.
- Opus 3: merge defect checks by id, not wholesale replacement.
