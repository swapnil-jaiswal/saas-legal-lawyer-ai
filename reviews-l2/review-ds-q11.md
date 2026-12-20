# Review: Delhi High Court template and court choice (q11)

- Branch reviewed: origin/l2/q11-delhi-template
- Compared with: origin/main
- Commit reviewed: 00c01493c17856fc4d9be8b316cc569e98fde9b7 ("Add Delhi High Court template and court choice for new writ petitions")

Severity counts: HIGH 0, MEDIUM 2, LOW 2.

## MEDIUM

### 1. A saved default page set for writ petitions overrides the Delhi template's margins, font and spacing on export

Files and lines:
- apps/web/src/app/App.tsx:2232-2240 (copies the petition default page set into every new draft regardless of `input.templateId`)
- apps/web/src/app/useExport.ts:162-168 (`applyPageValues(template, pageValues, paperSize)` lays those values over the resolved Delhi template)
- apps/web/src/app/App.tsx:292-297 (the standard the page sets screen is built and checked against is always the default Lucknow template)

What is wrong:
The new court choice stores `templateId: 'delhi-hc'` in the draft body, but the new-draft path still copies the device's default page set for `docType` into the same body as `pageSettings`, without looking at the chosen court. On export, `useExport` resolves the Delhi template and then lays the draft's page values on top of it, so the saved set's values win over the Delhi template's margins/font/line spacing. A set saved before this branch can only have been made against the Lucknow default (the settings screen still uses the Lucknow template as its standard), so a Delhi draft can silently print Lucknow-style page values.

Concrete failing scenario:
An advocate has a default page set for "Writ petition" with, say, `topMm: 25.4` or `fontFamily: 'Cambria'` or `lineSpacingMultiple: 1.8` (any value they had customised from the Lucknow standard). They create a new draft, choose "Delhi High Court", and export. `App.onCreate` attaches `pageSettings: draftSettingsFromSet(set)`; `useDrafts.createDraft` stores it beside `templateId: 'delhi-hc'`; `useExport` resolves the Delhi template and then `applyPageValues` replaces the margins/font/spacing with the set's values. The Word file is built with the set's values rather than the Delhi template's 4 cm/2 cm margins and 1.5 line spacing, so the export does not use the chosen Delhi court format. The new tests never cover this because none of them render App/createDraft with a page library.

Suggested fix:
In `App.onCreate` (and `setPaperFor` for the paper summary), do not copy the `defaultPageSetFor(pageLibrary, docType)` copy when `input.templateId` names a non-default court template, or scope page-set defaults by court template id so a Lucknow set is never applied automatically to a Delhi draft. Keep the explicit choice of a set in the draft panel, where the advocate can still opt in.

## MEDIUM

### 2. Delhi stay application still prints Lucknow wording and blank court/bench lines instead of the Delhi court heading

Files and lines:
- packages/core/src/templateData/court-delhi-hc.v1.json:229-238 (`parts.stayTitle.lines`: `{{court}}`, `{{bench}}`, `"Civil Misc. Stay Application No. {{application_number}}"`)
- packages/core/src/templateData/court-delhi-hc.v1.json:173-176 (the same template's `causeTitle.courtLines` hard-codes `IN THE HIGH COURT OF DELHI AT NEW DELHI`)
- packages/core/src/parts.ts:91-116 (`{{court}}`/`{{bench}}` come only from typed case details; blank prints `__________`)
- scripts/release-check.delhi.test.ts:42-55 (reads only `expected/clean/petition/word`, never the stay document)

What is wrong:
The Delhi template hard-codes the Delhi cause-title line for petitions, but its stay application title was copied verbatim from the Lucknow default: it still depends on `{{court}}` and `{{bench}}` placeholders and still calls the document "Civil Misc. Stay Application No." (Allahabad/Lucknow wording). Case details are optional, so a Delhi draft that has not filled in `caseDetails.court` and `caseDetails.bench` produces a petition headed "IN THE HIGH COURT OF DELHI AT NEW DELHI" and a stay application whose first two lines are `__________`.

Concrete failing scenario:
The repository's own invented `samples/matters/clean.json` has no `caseDetails`. Creating a Delhi writ petition from it (as `scripts/release-check.delhi.test.ts` does) and exporting both documents produces `expected/clean/stay/word/document.xml` with two blank placeholder lines and "Civil Misc. Stay Application No. __________" rather than a Delhi High Court heading. The new test asserts only the petition XML, so it passes while the stay document is wrong.

Suggested fix:
Give `parts.stayTitle` Delhi-specific lines (the Delhi court heading, or the same `causeTitle.courtLines`, and Delhi-appropriate stay application wording) instead of inheriting the Lucknow placeholders/description, and extend `scripts/release-check.delhi.test.ts` to inspect the stay document XML as well.

## LOW

### 3. Hindi label test cannot fail when the Hindi entries are missing

Files and lines:
- apps/web/src/features/drafts/NewDraftForm.court.test.tsx:61-66
- packages/core/src/i18n.ts:154-158 (`translate` returns the key itself when a key is not in the catalogue)

What is wrong:
The test named "reads the court labels in Hindi when the catalogue is bound to Hindi" builds its expected accessible names with `translate('hi', key)` and passes a `t` that calls the same `translate('hi', key)` to the component. Because `translate` returns the raw key for a missing or non-string entry, both sides would show the same fallback (the key string) if `stagesix_home.court.*` were removed from the Hindi catalogue or had English-only text; the test would still pass. It verifies only that the component uses the `t` prop, not that Hindi labels exist or are Hindi.

Concrete failing scenario:
Delete the three `stagesix_home.court.*` entries from `packages/core/src/i18n-areas/stagesix_home.ts` (or set their `hi` values to the English strings). The test still passes, despite the comment/test name saying every label comes from the English and Hindi catalogue.

Suggested fix:
Assert the literal Hindi strings (or at minimum that `translate('hi', key)` differs from `translate('en', key)` and is not equal to the key and contains Devanagari), and add a catalogue completeness check for the new keys.

## LOW

### 4. `templateId` is an unconstrained string in the new public contracts

Files and lines:
- apps/web/src/contract.ts:153 (`NewDraftFormProps.onCreate` `templateId?: string`)
- apps/web/src/app/useDrafts.ts:48 (`NewDraftInput.templateId?: string`)
- apps/web/src/features/drafts/NewDraftForm.tsx:85-88 and 218 (`COURT_CHOICES` ids and `courtTemplate` state typed as `string`)

What is wrong:
The new contract and state accept any string for a court template id even though the branch ships exactly two known ids (`default` and `delhi-hc`, already exported as literal constants). A typo or a future caller passing an unknown id compiles, is stored in the draft body, and at export `resolveTemplate` silently falls back to the Lucknow default with only a fallback warning, rather than being caught by the type checker.

Concrete failing scenario:
A caller passes `templateId: 'delhi'` (missing `-hc`) to `createDraft` or the form. TypeScript accepts it, the draft is stored with `templateId: 'delhi'`, the form/UI shows no error, and the exported Word file is a Lucknow draft with a `template_fallback` warning.

Suggested fix:
Define a `CourtTemplateId` union (at least `typeof DEFAULT_COURT_TEMPLATE_ID | typeof DELHI_HC_COURT_TEMPLATE_ID`, or derive it from the catalogue) and use it in `NewDraftFormProps`, `NewDraftInput`, `COURT_CHOICES` and the form state.
