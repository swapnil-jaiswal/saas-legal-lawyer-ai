# Recheck: l2/q14-doc-questions-ui

Branch: `origin/l2/q14-doc-questions-ui`
Earlier review: `origin/l2/rv-q14:reviews-l2/review-ds-q14.md`, written against `cd0fe9d87c006571e5507c98adaa9d5a9ba7fa0b`.
Fix commits after it: `1214ad0` through `4953b87` (nine "Fix review" commits; product files touched are `applications.ts`, `doctypeRegistry.ts`, `i18n-areas/doctypes.ts`, `SentContent.tsx` and `MatterWorkspace.tsx`, the rest tests).

The earlier review had no HIGH findings.

## Earlier MEDIUM findings

### 1. Interim relief prayer is numbered by the petition template rule, not the definition — FIXED

`packages/core/src/doctypes/applications.ts:63` now gives the prayer its own key `interim_prayer`, with `:66` updated `contextFrom`, `:70` its own numbering rule `interim_prayer: { group: 'interim_prayer', style: 'arabic' }`, and `:76` the layout slot updated. `packages/core/src/paragraphLabels.ts:20` therefore looks up `rules.interim_prayer` (absent from the court template) and falls back to `definition.numbering.interim_prayer` (`arabic`). The added test at `packages/core/src/doctypes/applications.test.ts:119-141` exercises `paragraphLabels` with the petition `prayer` rule present and gets `1`, `2`. The reported behaviour is fixed.

### 2. New counter-affidavit (and interim-relief) sections show raw section ids in the "What will be sent" preview — FIXED

`apps/web/src/features/sections/SentContent.tsx:190-191` and `:211` now call `sectionName(t, id)` imported at `:10` from `questionGroups.ts`. `apps/web/src/features/questions/questionGroups.ts:94-105` maps a definition section key to its definition title and then to the title-slug catalogue key, so `para_wise_reply` resolves to `sections.title.para_wise_reply_to_the_writ_petition` and `application_affidavit` to `sections.title.affidavit_in_support` in both languages. Tests added at `apps/web/src/features/sections/SentContent.test.tsx:344-367` cover `para_wise_reply` in English and Hindi. Fixed.

### 3. Registry validation ignores the new `DocQuestion.kind` and `titleVariants` fields (type hole) — FIXED

`packages/core/src/doctypeRegistry.ts:174` validates `question.kind` against `QUESTION_KINDS = ['text', 'yes_no']` (`:25`) whenever present. `:178-194` validates `titleVariants`: array, object entries, `question` a declared question key (`:185-188`), boolean `answer` (`:189`), non-empty string `title` (`:190-191`). Tests at `packages/core/src/doctypeRegistry.test.ts:117-144` and `:182-194` cover accepted values and each malformed case, including through `buildRegistry`. Fixed.

## New HIGH problems

### Old interim-relief drafts and backups lose their stored prayer after the section-key rename

Commit `1214ad0` fixes finding 1 by renaming the persisted section key from `prayer` to `interim_prayer` in the `interim_relief_application` definition (`packages/core/src/doctypes/applications.ts:63,66,70,76`), and no migration or alias was added for existing matter bodies.

Every draft or backup saved by the reviewed branch (or by a build between `57d7f3c` and `cd0fe9d`) for an `interim_relief_application` stores its prayer under `matter.sections.prayer`. After the fix:

- `packages/core/src/paragraphLabels.ts:19-24` iterates only `definition.sections` (`interim_prayer`) and reads `m.sections[section.key]`, so the stored `sections.prayer` is never numbered or shown.
- `packages/core/src/buildDocument.ts:420-427` calls `modelSection('interim_prayer')`, finds no revision, and emits `section_missing: 'interim_prayer'`; the old prayer text is not printed in the paper or the Word file.
- `packages/core/src/exportGate.ts:75-82` (`sectionsWithoutText`) reports the required `interim_prayer` as missing, so an old draft that was complete before the fix is now blocked from download until the advocate redrafts the prayer. If they redraft, the body then holds both `prayer` (orphaned) and `interim_prayer`, and the old text is silently discarded from the output.
- `packages/core/src/matterOps.ts:367` (`parseSections`) keeps stored section keys unchanged, so opening/saving an old draft or restoring an encrypted backup preserves the orphaned `prayer` key rather than mapping it.

Suggested fix: keep the stored key `prayer` and remove the template-rule collision in `paragraphLabels.ts` for non-version-1 definitions (prefer `definition.numbering[section.key]` when the definition declares it), or migrate/alias `sections.prayer` to `interim_prayer` for `interim_relief_application` when reading a matter and in the definition/export lookups. A migration test with a pre-fix body holding `sections.prayer` should assert the prayer prints and `paragraphLabels` returns `1`, `2`.
