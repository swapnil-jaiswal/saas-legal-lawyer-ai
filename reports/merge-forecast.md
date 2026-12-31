# Merge forecast for 1.59.0

Base: l2/ready-next-1580b 0b44b78c. Each unmerged l2/ready-* head with code changes was merged alone onto the base (git merge-tree), then the merged state got the type check, the head's own test files and the two pin tests (packages/core/src/oldDrafts.paper.test.ts, apps/web/src/app/oldDrafts.test.tsx), one head after the other (vitest 1536 MB, typecheck 2560 MB).
Pin tests on the base itself: 46 passed of 46.

Heads: 70; merge alone without conflict: 41; conflict: 29; pass all checks: 35.

## Suggested order (pass all checks)

Own areas first, then heads that touch L1 files (after L1's 1.59.0 pieces). Heads that share no file with another head come first; heads that share files are listed with their partners and should be joined one after the other, rechecking each.

1. l2/ready-speed-core 8d500e77: 1 files, 1 own test files
2. l2/ready-a5-word-names 10fa5caf: 2 files, 1 own test files
3. l2/ready-b9-guide-pictures 079b5644: 2 files, 0 own test files
4. l2/ready-e1-draft-named-button d176c220: 2 files, 1 own test files
5. l2/ready-h8-formats-check 53db9ec8: 2 files, 1 own test files
6. l2/ready-k3-reading-too-large 48178357: 2 files, 1 own test files
7. l2/ready-release-check-heap-fix 21652d9c: 4 files, 2 own test files
8. l2/ready-a7-copy-case ac2b6bfd: 8 files, 6 own test files
9. l2/ready-e6-scan-leave-question 5b294329: 2 files, 1 own test files; shares files with n9-one-tool
10. l2/ready-e7-guide-basis-after-draft 9e294663: 2 files, 1 own test files; shares files with rp-fv3-up1550en-n1570b
11. l2/ready-n9-one-tool caf9647a: 2 files, 1 own test files; shares files with b7-after-download, e6-scan-leave-question, test-health
12. l2/ready-a4-number-run 8a26d40a: 2 files, 1 own test files , L1 FILES
13. l2/ready-b6-walk-phone b72a1608: 2 files, 1 own test files , L1 FILES
14. l2/ready-g7-drive-two-devices 2de9b145: 2 files, 1 own test files , L1 FILES
15. l2/ready-j12-start-keyboard 920e182c: 2 files, 1 own test files , L1 FILES
16. l2/ready-dates-table d0fade76: 3 files, 2 own test files , L1 FILES
17. l2/ready-a3-1908 cf267d99: 4 files, 2 own test files , L1 FILES
18. l2/ready-b2-walk-1570-writ 96aac6eb: 4 files, 2 own test files , L1 FILES
19. l2/ready-r-appeal-bench 55a29b13: 4 files, 2 own test files , L1 FILES
20. l2/ready-b7-return-visit 93e16825: 5 files, 2 own test files , L1 FILES
21. l2/ready-t-reading 39d6aee8: 5 files, 2 own test files , L1 FILES
22. l2/ready-t-phone-tabs 50a6cefa: 6 files, 2 own test files , L1 FILES
23. l2/ready-a1-facts-as-typed 031e831c: 8 files, 5 own test files , L1 FILES
24. l2/ready-c4-send-on-top 9d0eabdd: 9 files, 8 own test files , L1 FILES
25. l2/ready-d1-hindi-earlier-petition 2af4ed72: 2 files, 1 own test files , L1 FILES; shares files with e9-english-no-earlier
26. l2/ready-e8-drafting-status-role 9e627ac8: 2 files, 1 own test files , L1 FILES; shares files with b12-keyboard, n3-judgments
27. l2/ready-e9-english-no-earlier daf5ec1d: 2 files, 1 own test files , L1 FILES; shares files with d1-hindi-earlier-petition
28. l2/ready-b12-keyboard 8501fbf5: 3 files, 1 own test files , L1 FILES; shares files with e8-drafting-status-role, n3-judgments
29. l2/ready-j3-judgments-search 84122632: 3 files, 1 own test files , L1 FILES; shares files with g8-safe-content, n3-judgments
30. l2/ready-b1-basis-one-place 33249447: 4 files, 2 own test files , L1 FILES; shares files with a6-empty-start
31. l2/ready-g8-safe-content a98d96b8: 4 files, 1 own test files , L1 FILES; shares files with j3-judgments-search, n3-judgments
32. l2/ready-rp-fv3-up1510enb-n1570b 20ca9c75: 4 files, 2 own test files , L1 FILES; shares files with rp-fv3-up1471en-n1570b, rp-fv3-up1471hib-n1570b, rp-fv3-up1550en-n1570b
33. l2/ready-b7-after-download 30c5e0bc: 5 files, 3 own test files , L1 FILES; shares files with n9-one-tool, test-health
34. l2/ready-n3-judgments 46e896ed: 12 files, 5 own test files , L1 FILES; shares files with b12-keyboard, e8-drafting-status-role, g8-safe-content, j3-judgments-search
35. l2/ready-rp-fv3-up1550en-n1570b 24315a73: 15 files, 7 own test files , L1 FILES; shares files with e7-guide-basis-after-draft, rp-fv3-up1471en-n1570b, rp-fv3-up1471hib-n1570b, rp-fv3-up1510enb-n1570b

## Merge alone but a check fails

- l2/ready-docx-valid b1fa692a: fails `|core| packages/core/src/docxValid.test.ts > the Word file of every paper type > has well-formed parts, resolved relationships, good bookmarks, fields, tables, fonts, page and margins`. Likely cause: the new Word check finds 8 faults in files built on 1580b (newer paper parts); read the list before joining, may show real faults in the 1.58.0 print.
- l2/ready-test-health ef9bb898: fails `|web| apps/web/src/app/testHealth.guard.test.ts > repaired test files keep their cause fixed > the draft tools test waits on the panel, not on the module import`. Likely cause: its guard expects MatterWorkspace.draftTools.test.tsx without await import(); 1580b still has it (fl2-workspace repairs that file). Join after fl2-workspace.
- l2/ready-a2-answers-cover 0f24ccb1 (L1 FILES): fails `|core| packages/core/src/doctypes/answersCover.test.ts > the cover of answers: every question asked and where its answer goes > keeps every question of every paper type, and no paper type is left out `. Likely cause: the cover table counts 7 questions for injunction_application; 1580b asks 8, and earlierPetition answers now print outside the interview. Retake the table on 1580b (L1 doctypes test).
- l2/ready-rp-fv3-up1471en-n1570b 57287bd3 (L1 FILES): fails `|core| packages/core/src/detailsMissing.upgradePrompt.test.ts > a restored draft with no party age, parentage or address > names the missing notice addresses and stops the file`. Likely cause: on 1580b a restored older draft with no notice addresses is no longer stopped (old drafts print as at 8bb921a8); the test expects the stop. Older-draft rule wins: retake the test for paperLayout 2 drafts only.
- l2/ready-rp-fv3-up1471hib-n1570b 6314e621 (L1 FILES): fails `|core| packages/core/src/detailsMissing.upgradePrompt.test.ts > a restored draft with no party age or parentage > names the missing notice addresses and stops the file`. Likely cause: same as rp-fv3-up1471en-n1570b.
- l2/ready-a6-empty-start 63b1d2f7 (L1 FILES): fails `|web| apps/web/src/features/export/ExportChecks.emptyRequiredLabels.test.tsx > the detail labels of every required-fields-only draft > names a side word, the filed-under provision and the impugned ord`. Likely cause: the Hindi label of 'Filed under' on 1580b is the longer question text; the test expects the short label. Align the test or the label with L1's 1.59.0 wording.

## Conflict with the base

- l2/ready-amt-tiny 5933f021 (L1 FILES): packages/core/src/amountWords.test.ts, packages/core/src/amountWords.ts
- l2/ready-b8-guide-1580 83d855b7 (L1 FILES): docs/guide/18-document-types.md, docs/guide/27-legal-paper.md, docs/guide/guide-reality.test.ts
- l2/ready-batch-more d7655a0b (L1 FILES): apps/web/src/features/doctype/DocQuestionsPanel.tsx, apps/web/src/features/matter/AppealSides.screens.test.tsx, apps/web/src/features/sections/StayTitleEditor.test.tsx, apps/web/src/features/sections/StayTitleEditor.tsx, apps/web/src/ui/SideSheet.tsx, packages/core/src/annexures.test.ts, packages/core/src/buildDocument.ts, packages/core/src/causeApplicantLabels.test.ts, packages/core/src/causeLabels.ts, packages/core/src/causeTitleContext.ts, packages/core/src/causeTitleLabels.test.ts, packages/core/src/civilCourts.ts
- l2/ready-c-first-use 53aa4a6c (L1 FILES): apps/web/src/features/reading/ReadingPanel.tsx
- l2/ready-calendar-hearing d70cd580 (L1 FILES): apps/web/src/app/useMatterAutosave.ts
- l2/ready-e4-note-court-marker 509cba90 (L1 FILES): packages/core/src/checks.speed.test.ts
- l2/ready-empty-answers 6f8d326b (L1 FILES): apps/web/src/app/useExport.test.tsx, packages/core/src/buildDocument.ts, packages/core/src/printedTexts.ts
- l2/ready-g10-revise-one 648fcdf4 (L1 FILES): apps/web/src/drafting/runSection.ts, packages/core/src/sections.ts
- l2/ready-g4-word-editing 3480e9b3 (L1 FILES): apps/web/src/export/docxXml.ts
- l2/ready-gf312-speed 280e26c2: packages/core/src/checks.speed.test.ts
- l2/ready-guide-1570 e07b0fe9 (L1 FILES): docs/guide/18-document-types.md, docs/guide/27-legal-paper.md, docs/guide/guide-reality.test.ts
- l2/ready-long-inputs 5dbc00d9 (L1 FILES): packages/core/src/parts.ts
- l2/ready-n-notice-parties 8ff489db (L1 FILES): packages/core/src/hindiLabels.test.ts, packages/core/src/noticeParties.test.ts, packages/core/src/noticeParties.ts
- l2/ready-n-notice-q 52107352 (L1 FILES): apps/web/src/app/useDrafts.ts, apps/web/src/features/doctype/DateFieldsPanel.tsx, apps/web/src/features/doctype/DocQuestionsPanel.tsx, apps/web/src/features/doctype/DocTypeLabels.tsx, apps/web/src/features/entry/DraftOverview.tsx, apps/web/src/features/matter/Interview.tsx, packages/core/src/docAnswers.ts, packages/core/src/doctype.ts, packages/core/src/doctypes/injunctionApplication.test.ts, packages/core/src/doctypes/noticeFiledUnder.test.ts, packages/core/src/doctypes/noticeQuestions.test.ts, packages/core/src/doctypes/notices.ts
- l2/ready-notice-words eb671802 (L1 FILES): apps/web/src/app/useDrafting.noticeSides.test.ts, apps/web/src/app/useDrafting.ts, packages/core/src/exportGate.noticeSideWords.test.ts, packages/core/src/exportGate.ts, packages/core/src/i18n-areas/export_panel.ts, packages/core/src/messages.test.ts, packages/core/src/noticeSideWords.test.ts, packages/core/src/noticeSideWords.ts
- l2/ready-prefill 8f095d0f: packages/core/src/draftRepair.test.ts
- l2/ready-r-annexure-suggest 5553d7ed (L1 FILES): apps/web/src/features/doctype/DocSuggestions.tsx, apps/web/src/features/matter/AnnexureList.tsx
- l2/ready-rejoinder-questions 592bed9e (L1 FILES): apps/web/src/features/matter/Interview.paper.test.tsx, apps/web/src/features/matter/PasteEntry.tsx, docs/hindi-translator-questions.md, packages/core/src/doctypes/injunctionApplication.test.ts, packages/core/src/i18n-areas/facts.ts, packages/core/src/interviewTopics.ts, packages/core/src/rejoinderQuestions.test.ts
- l2/ready-req-dates d98bbd5c (L1 FILES): apps/web/src/app/MatterWorkspace.doctypes.test.tsx, apps/web/src/app/MatterWorkspace.tsx, apps/web/src/app/useExport.test.tsx, apps/web/src/features/export/ExportChecks.test.tsx, apps/web/src/features/export/ExportChecks.tsx, e2e/requiredDates.spec.ts, packages/core/src/buildDocument.ts, packages/core/src/doctypeBuild.test.ts, packages/core/src/doctypes/caseApplications.build.test.ts, packages/core/src/doctypes/notices.cheque.test.ts, packages/core/src/export.ts, packages/core/src/exportGate.requiredDates.test.ts
- l2/ready-rp-fv-counter e0b02de4 (L1 FILES): apps/web/src/features/entry/DraftOverview.tsx, apps/web/src/features/matter/CaseDetails.tsx, apps/web/src/features/matter/PartySheet.tsx, apps/web/src/features/matter/PasteEntry.counter.test.tsx, apps/web/src/features/matter/PasteEntry.tsx, apps/web/src/ui/Fold.tsx, packages/core/src/buildDocument.ts, packages/core/src/counterAffidavitNumbering.test.ts, packages/core/src/doctype.ts, packages/core/src/doctypeBuild.test.ts, packages/core/src/doctypes/counterAffidavit.test.ts, packages/core/src/doctypes/counterAffidavit.ts
- l2/ready-rp-fv-injunction 06328259 (L1 FILES): apps/web/src/features/doctype/DocQuestionsPanel.tsx, apps/web/src/features/matter/PartySheet.tsx, packages/core/src/buildDocument.ts, packages/core/src/docAnswers.ts, packages/core/src/doctype.ts, packages/core/src/doctypeBuild.test.ts, packages/core/src/exportGate.ts, packages/core/src/filingChoices.test.ts, packages/core/src/filingChoices.ts, packages/core/src/parts.ts, packages/core/src/printedTexts.ts, packages/core/src/visibleText.test.ts
- l2/ready-rp-fv-n106 3baeeb09 (L1 FILES): apps/web/src/app/MatterWorkspace.doctypes.test.tsx, apps/web/src/features/matter/Interview.paper.test.tsx, apps/web/src/features/matter/Interview.tsx, packages/core/src/buildDocument.ts, packages/core/src/docAnswers.ts, packages/core/src/doctype.ts, packages/core/src/doctypes/injunctionApplication.test.ts, packages/core/src/doctypes/notices.ts, packages/core/src/exportGate.test.ts, packages/core/src/filedUnder.test.ts, packages/core/src/hindiLabels.test.ts, packages/core/src/interviewTopics.test.ts
- l2/ready-rp-fv-plaint 6162f35a (L1 FILES): apps/web/src/features/entry/stepStatus.ts, packages/core/src/exportGate.doctypes.test.ts, packages/core/src/exportGate.ts, packages/core/src/hindiLabels.test.ts, packages/core/src/neededCaseDetails.test.ts, packages/core/src/parts.ts, packages/core/src/printedTexts.ts
- l2/ready-rp-fv-writ 57eb49b2 (L1 FILES): apps/web/src/features/drafts/NewDraftForm.tsx, apps/web/src/features/matter/PartySheet.tsx, packages/core/src/buildDocument.test.ts, packages/core/src/export.ts, packages/core/src/exportGate.test.ts, packages/core/src/exportGate.ts, packages/core/src/filingChoices.test.ts, packages/core/src/i18n-areas/export_panel.test.ts, packages/core/src/i18n-areas/export_panel.ts, packages/core/src/i18n-areas/stagesix_home.ts, packages/core/src/messages.test.ts, packages/core/src/messages.ts
- l2/ready-rp-fv-ws aa935e44 (L1 FILES): apps/web/src/features/matter/AppealSides.screens.test.tsx, apps/web/src/features/questions/questionGroups.test.ts, apps/web/src/features/sections/SentContent.tsx, packages/core/src/buildDocument.ts, packages/core/src/causeTitleContext.ts, packages/core/src/causeTitleLabels.test.ts, packages/core/src/counterAffidavitNumbering.test.ts, packages/core/src/doctypes/injunctionApplication.test.ts, packages/core/src/doctypes/pleadings.ts, packages/core/src/exportGate.doctypes.test.ts, packages/core/src/hindiLabels.test.ts, packages/core/src/messages.test.ts
- l2/ready-rp-fv3-counter-n1570b b55eddd7 (L1 FILES): apps/web/src/app/useExport.test.tsx, apps/web/src/app/useExport.ts
- l2/ready-rp-fv3-up1471hia-n1570b 712701a6 (L1 FILES): packages/core/src/exportGate.ts
- l2/ready-t-form a6c91873 (L1 FILES): apps/web/src/features/doctype/DocTypePicker.hindi.test.tsx, apps/web/src/features/doctype/DocTypePicker.tsx, apps/web/src/features/drafts/NewDraftForm.court.test.tsx, apps/web/src/features/drafts/NewDraftForm.docType.test.tsx, apps/web/src/features/drafts/NewDraftForm.tsx, packages/core/src/i18n-areas/doctypes.ts, packages/core/src/i18n-areas/stagesix_home.ts
- l2/ready-t-interview b86a4e3c (L1 FILES): apps/web/src/features/matter/Interview.tsx

## Notes

- "L1 FILES" uses OWNED-BY-L1.md from l1/handover-l2 plus the 1.59.0 core list, so it is wider than READY.md's list.
- Every head was checked alone on 1580b. Heads that share files must be rechecked after each join; the conflicts above are with the base only.
- No head in the suggested order changes a pin file, and the two pin tests passed on every merged state listed there.
- Run on L2 31 Dec 10:33 PM to 11:12 PM IST, during the DeepSeek pause, without any model call.
