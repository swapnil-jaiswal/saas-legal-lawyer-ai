# Recheck 2: l2/q15-annexure-application-ui (DeepSeek, read-only)

Branch: `origin/l2/q15-annexure-application-ui` at `206ed473cd1e541cfed490abd2f4c6dd3cde3d6e` ("Fix review: one default application for annexures in list and PDF panel"). Earlier review: `reviews-n21/recheck-q15.md` at `4b2b2d3`. Method: static read of the new commit and surrounding code; no code changed, no test suite run (fresh clone has no node_modules).

## Earlier HIGH: annexure list and PDF panel disagreed on the default application when the export document is the stay application, and "Stay application" was stored as absence.

FIXED.

- `apps/web/src/features/export/PdfJoinPanel.tsx:315-316` now derives the annexure options and default from the draft's own document type (`docType`), not the effective export document: `annexureApplicationIds = applicationIdsFor(docType)` and `annexureDefaultApplication = defaultApplicationFor(docType)`. For a petition draft this is the main petition in both export documents, the same function `apps/web/src/features/matter/AnnexureList.tsx:235` uses.
- The annexure select (`PdfJoinPanel.tsx:973-974`) and the planned annexure rows (`PdfJoinPanel.tsx:350`) both use `effectiveApplication(annexure.application, docType)`, so the panel's display and the join agree with the list (`AnnexureList.tsx:132-135`).
- The storage fallback passed to `withAnnexureApplication` is the same shared default (`PdfJoinPanel.tsx:430`), so a "Stay application" choice on a petition-draft annexure differs from the fallback `main` and is stored explicitly (`packages/core/src/filingApplications.ts:61-67`); a return to "Main petition" removes the field, matching `AnnexureList.tsx:257`. Reloading reads the stored `'stay'` back in both petition and stay export documents (new test in `PdfJoinPanel.applicationControl.test.tsx:202-228`; unit test `filingApplications.test.ts:70-80`).
- The main part still follows the export document: `PdfJoinPanel.tsx:308,310-312,415,940` keep `mainApplication` on `effectiveDocType`, so a petition draft in the stay export document defaults the main part to "Stay application" while an unset annexure defaults to "Main petition" (new test `PdfJoinPanel.applicationControl.test.tsx:155-183`). A stored `misc_application` on an annexure is now kept and planned as itself in the stay export document instead of being rewritten to "Stay application" (`PdfJoinPanel.tsx:315,350,973`; new test lines 185-204).

## New HIGH bug introduced by this fix

NONE FOUND.

- Wrong grouping: with "One PDF per application", grouping follows the visible per-part choices, which now match between list and panel. In a petition draft with the stay export document and `onePerApplication`, the main part (default `stay`) becomes the "Stay application" group and unset annexures (default `main`) become the "Main petition" group; this is the direct consequence of the intended per-row applications and is shown in both screens, not a hidden mismatch. The pure planner still falls a missing annexure application back to `MAIN_PART_KEY` (`packages/core/src/pdfJoinPlan.ts:284`), matching the panel's `main` default for petition drafts.
- Lost choices: the stay choice is persisted outright (`filingApplications.ts:66`, `PdfJoinPanel.tsx:430`); `misc_application` and other offered applications are no longer filtered out by the stay export options because the annexure select uses the draft's full option list (`PdfJoinPanel.tsx:315,974`). For application drafts (`docType` is the application, e.g. `stay`, `misc_application`), both screens call `defaultApplicationFor(docType)` and store/drop against that same default.
- Old drafts changing: an annexure with no `application` is still left untouched on open (`AnnexureList.tsx:132-135` only reads; `PdfJoinPanel.tsx:430` writes only on selection). Its displayed default in the stay export document changes from "Stay application" to "Main petition", which is the reviewed fix and now matches the list; no stored field is added or removed for an untouched old draft. Explicit stored values (including `stay`) render and plan unchanged.

Verdict: FIXED at `206ed47`; no new HIGH introduced.
