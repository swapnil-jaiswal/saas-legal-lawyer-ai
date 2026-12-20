# Recheck 2: l2/q14-doc-questions-ui

Reviewed commit `43d29ac` ("Fix review: keep interim relief prayer saved under the old key") against the HIGH finding in `reviews-n21/recheck-q14.md`.

## Result: FIXED

`packages/core/src/matterOps.ts:555-565` migrates a stored `sections.prayer` to `sections.interim_prayer` inside `parseMatterBody` when `matter.docTypeId === 'interim_relief_application'` and `interim_prayer` is absent, preserving all revisions and paragraphs and setting `sectionId: 'interim_prayer'`, then deleting the legacy `prayer` key. This covers the paths the earlier finding named:

- Opening a draft and building a document: the workspace reads stored bodies through `readMatter` -> `parseMatterBody` (`apps/web/src/app/matterBody.ts:35`), so `paragraphLabels` (`packages/core/src/paragraphLabels.ts:19-24`), `buildDocument` and `exportGate` all see the migrated `interim_prayer` section. Numbering resolves to the definition rule at `packages/core/src/doctypes/applications.ts:70` (`arabic`, no template `prayer` collision since the key is `interim_prayer`).
- Backups: restore writes the raw backup body (`apps/web/src/app/restoreBackup.ts`), and the restored draft is migrated when opened through `parseMatterBody`; the new test at `apps/web/src/app/restoreBackup.interimPrayer.test.ts` asserts the prayer text survives encryption/decryption, restore and parsing, with the key moved to `interim_prayer`.
- Other document types: migration is gated on `docTypeId === 'interim_relief_application'` at `matterOps.ts:559`, so a petition body's `sections.prayer` is untouched (test at `packages/core/src/interimPrayerMigration.test.ts:120-132`).

Tests added at `packages/core/src/interimPrayerMigration.test.ts` cover opening, numbering (1, 2, 3), document build without `section_missing`, export gate pass, the both-keys case, and non-interim doc types. (Tests were reviewed statically; the clone had no installed `node_modules`, so vitest could not be run.)

## New HIGH bugs introduced: none found

- No data loss in the migrated case: paragraphs and revisions are copied wholesale and the old key is removed only after the new key is written.
- When both `prayer` and `interim_prayer` are stored (`matterOps.ts:562`), `interim_prayer` wins and the old `prayer` entry is retained in the body, so no stored text is destroyed. It is orphaned from the interim relief definition's section list (not shown or exported), which is a UX/cleanup caveat rather than silent data loss.
- Other doc types are unaffected by the `docTypeId` guard.
- Backups: old backups restore with the prayer intact because migration runs on read; re-exported backups of an unopened old draft keep the legacy key and migrate again on restore.
- `interim_prayer` is a known section id (derived from `ALL_DEFINITIONS` in `matterOps.ts:37-40`), so a migrated body round-trips without relabelling the section to `facts`.

## Notes for follow-up (not HIGH)

- While both keys exist, the orphaned `sections.prayer` text for an interim relief draft has no screen or export surface; consider folding it into `interim_prayer` or dropping it in a later cleanup if desired.
