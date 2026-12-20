# Recheck: l2/q15-annexure-application-ui (DeepSeek, read-only)

Branch: `origin/l2/q15-annexure-application-ui` at `4b2b2d3`. Earlier review: `54b21f7120d12e9024ca674fc197f68975cc8e02` (`reviews-l2/review-ds-q15.md`). Method: static read of the branch and its "Fix review" commits (`498af51`, `864af21`, `787551c`, `a686fbc`, `9326249`, `14abfe9`, `1396954`, `c118ed6`, `60243c4`, `8ff122e`, `4b2b2d3`, with merge `cde183e`); no code changed, no test suite run (fresh clone has no node_modules).

## Earlier HIGH findings

1. FIXED — HIGH [annexure with no `application` inherited the main part's application instead of the draft default; the two screens could disagree].
   - `apps/web/src/features/export/PdfJoinPanel.tsx:345` now passes `effectiveApplication(annexure.application, effectiveDocType)` for every annexure row into `planFiling`; `PdfJoinPanel.tsx:965` uses the same value for the annexure select; `PdfJoinPanel.tsx:423` calls `withAnnexureApplication(..., defaultApplication)` instead of `mainApplication`.
   - `packages/core/src/pdfJoinPlan.ts:284` now falls an annexure with no application back to `MAIN_PART_KEY`, not the main row's application; the main row keeps its own `mainApplication` at `pdfJoinPlan.ts:270`.
   - `apps/web/src/features/matter/AnnexureList.tsx:132-135` reads the same stored field with `defaultApplicationFor(docType)` fallback and only shows an offered id. The petition + changed-main-part scenario and the stay-draft-with-only-annexure scenario are both covered by the updated tests (`PdfJoinPanel.applicationControl.test.tsx`, `filingApplications.test.ts`, `pdfJoinApplications.test.ts`).

2. FIXED — HIGH [PDF panel did not know the Export document selected in the same draft].
   - `apps/web/src/app/MatterWorkspace.tsx:2474` passes `document={document}` to `PdfJoinPanel`.
   - `apps/web/src/features/export/PdfJoinPanel.tsx:308` computes `effectiveDocType = docType === 'petition' && document === 'stay' ? 'stay' : docType`; lines 309-311 use it for `applicationIdsFor`, `defaultApplicationFor` and the main application. A petition draft switched to the stay document now defaults the main part and unset annexures to the stay application (`PdfJoinPanel.applicationControl.test.tsx` covers this). See the new HIGH below for a side effect on annexure storage/display.

## Earlier MEDIUM findings

3. FIXED — MEDIUM [`applicationIdsFor` only offered applications whose `parent === base.id`, so miscellaneous/condonation/early-hearing/amendment/substitution were unreachable in a petition draft].
   - `packages/core/src/filingApplications.ts:21-31` now includes application definitions with `definition.parent === base.id` and, for a petition base, every application definition with `parent === null` (`filingApplications.ts:26`). A petition draft now offers main, stay, misc, condonation, early hearing, amendment and substitution; the test expectation in `packages/core/src/filingApplications.test.ts:18-22` was updated. Labels for all of them are present in `packages/core/src/i18n-areas/pdf_join.ts:43-48` and `i18n-areas/annexures.ts:13-17`.

4. FIXED — MEDIUM [over-limit message under "One PDF per application" named the wrong part/used an output index as a row index].
   - `apps/web/src/features/export/PdfJoinPanel.tsx:797-823` now maps an over-limit output back to its own `outputs[index].fileName` first (`PdfJoinPanel.tsx:811-812`), and when that is blank builds group keys from `usedRows` in first-row order (`PdfJoinPanel.tsx:802-807`), matching the grouping order in `apps/web/src/export/pdfJoin.ts:319-338`; an output is named as the group's application label or the draft title, never `usedRows[outputIndex]` for a split filing (`PdfJoinPanel.tsx:810-822`). Non-split whole-filing and per-part names are preserved. Covered by `PdfJoinPanel.applications.test.tsx`.

## Earlier LOW findings (for completeness)

5. FIXED (LOW) — the two output modes are now exclusive in the panel: `PdfJoinPanel.tsx:996-999` shows whole-filing unchecked whenever `onePerApplication` is on and sends the opposite flag off when either mode is chosen (`{ oneFile: true, onePerApplication: false }` / `{ onePerApplication: true, oneFile: false }`). A stored record with both on displays per-application as the active mode, matching the join's precedence.

6. FIXED (LOW) — stored application ids are validated/trimmed when rendered: `PdfJoinPanel.tsx:345,965` uses `effectiveApplication` (`filingApplications.ts:47-51`, which checks `applicationIdsFor(docType).includes(named)`), and `AnnexureList.tsx:132-135` shows the default when a stored id is not offered. `pdfJoinChecks.ts`/`pdfJoinPlan.ts` continue to normalise the row value. Note `packages/core/src/matterOps.ts:291` still trims but does not reject an unknown stored id on load; it is harmless for display/join because both screens fall back consistently.

## New HIGH bug introduced by the fixes

NEW HIGH — a petition draft whose Export document is switched to the stay document still shows two different applications for the same annexure, and can lose an annexure's "Stay application" choice.

- `PdfJoinPanel.tsx:308-311` treats `docType === 'petition' && document === 'stay'` as a stay draft, so `defaultApplication` becomes `'stay'`; `PdfJoinPanel.tsx:345,965` therefore display and plan an annexure with no stored `application` as "Stay application". `PdfJoinPanel.tsx:423` also passes that same `'stay'` as the fallback to `withAnnexureApplication` (`filingApplications.ts:57-65`), which deletes `annexure.application` when the chosen value equals the fallback.
- `AnnexureList` still receives the draft's `docType`, not its Export document: `apps/web/src/app/MatterWorkspace.tsx:2309` passes `docType={docType}`, and `AnnexureList.tsx:234-235,132-135` defaults an unset annexure to `defaultApplicationFor('petition') === 'main'`.
- Failing scenario: petition draft, Annexure A-1 with no stored application, switch Export document to "Stay application". The PDF panel's "Filed with" shows A-1 as "Stay application"; the Annexure list shows the same A-1 as "Main petition". If the advocate selects "Main petition" and then back to "Stay application" in the PDF panel, `withAnnexureApplication` sees the choice equals the panel fallback `'stay'` and deletes the field, so the matter stores no choice; the Annexure list and the petition view read it as "Main petition" again, and save/load preserves the absence. Likewise a stored `misc_application` on A-1 is displayed/planned as "Stay application" in the panel (the stay option list excludes it) while the Annexure list still shows "Miscellaneous application".
- Root: display default in the panel is the effective document type (`PdfJoinPanel.tsx:310`) while the storage fallback for `withAnnexureApplication` and the list's default both assume the draft type (`PdfJoinPanel.tsx:423`, `AnnexureList.tsx:234-235`), so the two screens disagree and the panel cannot store an explicit "stay" choice for an annexure. Fix by keeping the panel's display/planning default as the effective document type, but dropping the stored field only against the draft's own default (or give `AnnexureList` and the PDF panel the same effective document type), and validate stored ids against the effective options without rewriting the list's view.

## Interim relief application under "Filed with"

NO. On this branch `packages/core/src/doctypes/applications.ts:56-87` defines only `misc_application`, `condonation_application`, `early_hearing_application`, `amendment_application` and `substitution_application` (all `parent: null`), and the only application with `parent: 'petition'` is `stay` (`packages/core/src/doctypes/v1.ts:74-82`). There is no `interim_relief_application` definition in this branch, so `applicationIdsFor('petition')` (`filingApplications.ts:21-31`) offers "Main petition", "Stay application", the five above, and cannot offer an interim relief application. (The definition exists on `origin/n21/q2-interim-abatement` in commit `57d7f3c`, not merged here; if it were merged with `parent: null`, line 26 would automatically include it for petitions.)

Verdict: earlier HIGH 1-2 and MEDIUM 3-4 are FIXED; LOW 5-6 are also addressed. One new HIGH remains in the interaction of the stay-document fix with the Annexure list/stored annexure field.
