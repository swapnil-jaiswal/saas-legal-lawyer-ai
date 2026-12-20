# Review: q14 doc-type questions UI

- Branch: `origin/l2/q14-doc-questions-ui` compared with `origin/main`
- Commit reviewed: `cd0fe9d87c006571e5507c98adaa9d5a9ba7fa0b`

## MEDIUM

### 1. Interim relief prayer is numbered by the petition template rule, not the definition

- `packages/core/src/doctypes/applications.ts:63-70` (`key: 'prayer'`, `INTERIM_NUMBERING.prayer = { group: 'prayer', style: 'arabic' }`)
- `packages/core/src/paragraphLabels.ts:20`

The new `prayer` section uses the same section key `prayer` as the version 1 petition. For a document type after version 1, `paragraphLabels` picks `rules[section.key] ?? definition.numbering[section.key]`, and the shipped court template already has a `prayer` rule (`group: 'prayer', style: 'lower_alpha', prefix: '(', suffix: ')'`). That rule wins, so the commentary in `applications.ts:60` ("numbered in arabic numerals like the application") and the test at `applications.test.ts:130` are not what the app and the exported file actually do.

Failing scenario: create an `interim_relief_application`, draft two paragraphs in `prayer`, open the paper or download the Word file. The paragraphs print as `(a)`, `(b)` instead of `1.`, `2.`; the same `paragraphLabels` map feeds the screen and the export, so both are wrong.

Fix: give the interim prayer its own section key (for example `interim_prayer`) with title `Prayer` and its own numbering rule, or make the post-version-1 branch of `paragraphLabels` prefer `definition.numbering[section.key]` over a template rule that belongs to another document's key. Add a test that asks `paragraphLabels` for an interim relief prayer and expects `1.`, `2.`.

### 2. New counter-affidavit (and interim-relief) sections show raw section ids in the "What will be sent" preview

- `apps/web/src/features/sections/SentContent.tsx:188-196`
- `packages/core/src/i18n-areas/sections.ts:43-47`
- `packages/core/src/doctypes/counterAffidavit.ts:15`
- `packages/core/src/doctypes/applications.ts:62-66`

`SentContent` resolves the section being drafted and each context section with `sections.title.${id}`, where `id` is the section key. The new catalogue entries added by the branch are keyed by title slug (`sections.title.para_wise_reply_to_the_writ_petition`, `sections.title.affidavit_in_support`), while the new definitions use section keys `para_wise_reply` and `application_affidavit`. Other screens (`SectionCard`, `questionGroups.sectionName`, `ExportChecks`) slugify the title, so they are fine; the send preview is not.

Failing scenario: open a `counter_affidavit` draft, draft the `para_wise_reply` section (or draft `verification`, whose `contextFrom` includes `para_wise_reply`), and open the preview under "Check what will be sent". The Section/Context heading shows `para_wise_reply` in both English and Hindi instead of "Para-wise reply to the writ petition" / "रिट याचिका का पैरा-वार उत्तर". The interim relief application drafts `application_affidavit` under the same raw id.

Fix: resolve section ids through the definition's section title before looking up the catalogue (reuse the title-slug helper from `questionGroups.sectionName` / `ExportChecks`), or make the catalogue lookup accept the definition key for every definition section. Add a Hindi and English SentContent test for `para_wise_reply`.

### 3. Registry validation ignores the new `DocQuestion.kind` and `titleVariants` fields (type hole)

- `packages/core/src/doctypeRegistry.ts:157-174` (question checks have no `kind` check; no `titleVariants` check anywhere in `check`)
- `packages/core/src/doctype.ts:47-57, 70`

`validateDefinition`/`buildRegistry` is the single gate every shipped and hostile definition passes through, and it checks every other field strictly, but the new fields are accepted without validation. `question.kind` may be any value (for example `kind: 'yesno'` or `kind: 7`), and `titleVariants` may be a non-array or entries with a non-boolean `answer`, a missing question key, or a non-string `title`; `validateDefinition` returns ok and `structuredClone`s the bad data.

Failing scenario: a later definition writes `kind: 'yesno'` instead of `yes_no`. `buildRegistry` accepts it; `DocQuestionsPanel` treats the question as free text (no radios), with no validation error or test failure. A `titleVariants` entry with `title: 7` reaches `buildCaseDocument` and puts a number into `CaseDocument.documentTitle`, and later `corePropsXml`'s `escapeXml(title)` fails at export.

Fix: validate `kind` with `oneOf` over `['text', 'yes_no']` when present, and validate `titleVariants` (array of objects, `question` matching a declared question key, boolean `answer`, non-empty string `title`); add registry tests for both.

## LOW

### 4. Wrong Hindi legal terms for the counter affidavit and for setting aside abatement

- `packages/core/src/i18n-areas/doctypes.ts:50` and `:73` (`प्रतिपत्र (Counter affidavit)`, `प्रतिपत्र (Counter)`)
- `packages/core/src/i18n-areas/doctypes.ts:214` and `:141-143` (`अभिहिति ... को अलग करना`)

`प्रतिपत्र` means a reply letter; the app already uses `शपथपत्र` for affidavit. A counter affidavit is `प्रति शपथपत्र` / `प्रतिशपथपत्र`, so the document picker, Document tab and draft list show the wrong Hindi name for the new type. In the substitution question and title variant, "setting aside" is translated as `अलग करना` ("to separate"), which is not the legal Hindi for setting aside (for example `अपास्त करना` / `निरस्त करना`), so the Hindi question and Hindi title variant say the application is for separating abatement.

Fix: change the two `counter_affidavit` labels to `प्रति शपथपत्र (Counter affidavit)` / `प्रति शपथपत्र (Counter)` and use the standard setting-aside verb in the substitution question and title variant. Keep both languages in the existing `हिंदी (English)` format.

### 5. Workspace tests overclaim and do not test save-back of old drafts

- `apps/web/src/app/MatterWorkspace.docQuestions.test.tsx:74-75`
- `apps/web/src/app/MatterWorkspace.docQuestions.test.tsx:78-90`

The comment at lines 74-75 says the assertion proves "the stored record was the one the workspace really wrote, not only a map the test read", but `store.get('d1')` is truthy because `fakeStore` was seeded with `d1`; the assertion passes even if the workspace never writes anything. The second test claims to open an older draft "unchanged" but only checks `rows.get('d1')?.body` immediately after opening; it never edits another field or flushes a save, so it would not catch a regression that writes `docAnswers: {}` on save. It also does not assert the stored body equals the original body (for example the workspace's type-pending write adds `docTypeId`).

Fix: in the first test read `await store.get('d1')` and assert its body carries `docAnswers: { setting_aside_abatement: true }`; in the second make an unrelated edit, flush, read the stored body, and assert `Object.hasOwn(body, 'docAnswers') === false` (and that the original fields are unchanged).

### 6. Docx title test bypasses the answer/variant path it claims to test

- `apps/web/src/export/docxXml.docTitle.test.ts:1-21`

The header says the test covers "the title variant a yes/no answer selects", but the test hand-builds a `CaseDocument` with `documentTitle` already set and never uses `docAnswers`, a definition's `titleVariants`, or `buildCaseDocument`. It only tests `doc.documentTitle ?? ...` in `corePropsXml`; the answer-to-`documentTitle` link and the `buildCaseDocument` -> `buildDocxParts` handoff are only covered by separate unit tests with no end-to-end assertion. A break in `buildCaseDocument`'s `matchingTitleVariant(definition, m.docAnswers)` call would still leave this test green.

Fix: build the document with `buildCaseDocument` from a `substitution_application` matter with `docAnswers: { setting_aside_abatement: true }` (and a second matter with the answer absent/false), pass the result to `buildDocxParts`, and assert `docProps/core.xml` contains the variant or definition title.

### 7. `__proto__` assertion in the docAnswers parse test is ineffective

- `packages/core/src/docAnswers.test.ts:28-33`

In the object literal, `__proto__: 'x'` sets the prototype (ignored for a string value); it does not create an own enumerable property, and `JSON.stringify` drops it. The test therefore never sends a `{"__proto__": ...}` key through `parseMatterBody`; the `GUARDED_KEYS` skip in `parseDocAnswers` is untested through this case.

Fix: construct the input with `JSON.parse('{"__proto__":"x","setting_aside_abatement":true}')` as the `docAnswers` value (or `Object.defineProperty` an own `__proto__` property) and assert the parsed answer object has no own `__proto__` key and `Object.getPrototypeOf(parsed.matter.docAnswers)` is `Object.prototype`.

### 8. Export tab still names the plain type after a title variant is selected

- `apps/web/src/app/MatterWorkspace.tsx:532`

`DocTypeExport` still prints `docTypeName(definition.id, t)` for the "Document type" line. For a substitution draft with `setting_aside_abatement: true`, the Document tab and the Word file's title become "Application for substitution and for setting aside abatement" while the Check and download tab still says "Document type: Substitution application" (and the draft header at line 1989 also stays plain).

Fix: pass the draft's `matter.docAnswers` into `DocTypeExport` and use `docTypeDisplayTitle(definition, answers, t)` for that line (and decide whether the header should follow the same rule) so all title surfaces agree.
