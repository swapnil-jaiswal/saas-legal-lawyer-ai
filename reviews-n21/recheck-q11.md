# Recheck: Delhi High Court template (q11)

- Branch rechecked: origin/l2/q11-delhi-template at 4a02ddc5e27af495dd92c34cfa892de2313cccd5
- Earlier review: origin/l2/rv-q11:reviews-l2/review-ds-q11.md (HIGH 0, MEDIUM 2, LOW 2)
- Fix commits checked: 4e874b0, ea82bb0, e76d062, 4a02ddc

## Earlier MEDIUM findings

1. FIXED — A saved default page set for writ petitions overrides the Delhi template's margins, font and spacing on export.
   `apps/web/src/app/App.tsx:2236-2241` now resolves `chosenCourt = input.templateId ?? DEFAULT_COURT_TEMPLATE_ID` and
   skips `defaultPageSetFor` when the chosen court is not the default, so no `pageSettings` copy is written into a Delhi
   draft. `apps/web/src/app/App.tsx:2260-2265` makes the same court check in `setPaperFor`, and the typing/call site is
   updated at `apps/web/src/contract.ts:156` and `apps/web/src/features/drafts/NewDraftForm.tsx:241-243`.
   Covered by `apps/web/src/app/newDraftPaper.test.tsx:186-214`.

2. FIXED — Delhi stay application still prints Lucknow wording and blank court/bench lines instead of the Delhi court heading.
   `packages/core/src/templateData/court-delhi-hc.v1.json:229-238` now uses the hard-coded
   `IN THE HIGH COURT OF DELHI AT NEW DELHI` heading and `C.M. Application No. {{application_number}}` wording instead of
   `{{court}}`/`{{bench}}` and `Civil Misc. Stay Application`; the obsolete `parts.stayTitle.lines.5` provenance entry is
   removed and the remaining provenance entries `0..4` cover the five lines. The release check now inspects the stay
   document at `scripts/release-check.delhi.test.ts:57-70`, and `packages/core/src/courtDelhi.test.ts:83-89` asserts the
   stay title.

## Earlier LOW findings (also addressed)

- LOW 3 FIXED — `apps/web/src/features/drafts/NewDraftForm.court.test.tsx:73-96` asserts literal Hindi labels plus
  Devanagari/non-English/non-key checks over `UI_CATALOGUE`.
- LOW 4 FIXED — `CourtTemplateId` is defined at `packages/core/src/templateData.ts:11` and used in
  `apps/web/src/contract.ts:154,156`, `apps/web/src/app/useDrafts.ts:49`, and
  `apps/web/src/features/drafts/NewDraftForm.tsx:86,219`.

## New HIGH bugs introduced by the fixes

None found.

## Verification run

- `npm run typecheck` passed.
- Targeted vitest run over the seven affected test files passed (25 tests).
- Full `npm test` passed (exit 0).
- `npm run release-check` passed (`release-check: ok`), confirming the Lucknow default expected outputs are byte-for-byte
  unchanged.
- `git diff c51462d..4a02ddc -- packages/core/src/templateData/court-default.v1.json samples` is empty: the Lucknow
  template and all stored sample expected documents are unchanged. The only template data changed by the fixes is the
  Delhi stay title/provenance.
