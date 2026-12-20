# Recheck: l2/q7-legal-default (DeepSeek, read-only)

Branch: origin/l2/q7-legal-default at 5b41dbd. Method: static read of the branch diff and the "Fix review" commits against the two earlier reviews; no code changed, no test suite run (fresh clone has no node_modules).

Earlier HIGH findings for l2/q7-legal-default: none in either review (review-sol-n21.md or review-ds-n21-b.md).

Earlier MEDIUM findings:

1. FIXED — review-sol-n21.md [MEDIUM] template revision still 2 after template data changed. Now `revision: 3` at packages/core/src/templateData/court-default.v1.json:6, pinned by packages/core/src/contract45.test.ts:37-38. Commit 3690628.

2. FIXED — review-sol-n21.md [MEDIUM] paper provenance still origin "plan", checkedOn null, confirmed false. Now packages/core/src/templateData/court-default.v1.json:312-318 records origin "lawyer", source "Practising advocate at the Lucknow Bench, December 2026", checkedOn "2026-12-20", confirmed true; contract45.test.ts:44-60 asserts it and packages/core/src/courtTemplate.test.ts:129-138 updates the unconfirmed-paths expectation. Commit b4fcdd5.

3. FIXED — review-sol-n21.md [MEDIUM] e2e/phoneF.spec.ts:70 expected the old closed summary 'A4 · English'. Now line 70 expects 'Legal · English' and line 81 still checks 'A4 · हिन्दी' after explicitly selecting A4. Commit 942b2b9.

4. FIXED — review-ds-n21-b.md [MEDIUM] samples/expected moved to legal because scripts/release-build.mjs stamped template.paper.defaultSize on samples with no stored paperSize. Now scripts/release-build.mjs:194-195 passes `paperSize: matter.paperSize` (samples carry none), so the docxXml A4 fallback applies; all samples/matters/expected document.xml files are back to A4 (`<w:pgSz w:w="11906" w:h="16838"/>`, e.g. clean/petition/word/document.xml:934) and have zero diff against origin/main, with sha256.txt restored. scripts/wordcheck/expect.ts:72-78 mirrors the A4 fallback, and scripts/release-check.test.ts:286-293 pins every repository sample on A4. Commit cf171ba.

Earlier LOW findings also addressed: PLAIN_TEMPLATE now defaults to legal (packages/core/src/template.ts:74, templateInvalid.test.tsx:52); MatterWorkspace falls back to A4 for a record with no stored size (apps/web/src/app/MatterWorkspace.tsx:1232); legacy A4 record test now uses a valid stored paperSize through the shipped template/export (apps/web/src/app/MatterWorkspace.test.tsx:1101-1117); reading note docx leaves paper unset so docxXml uses A4 (apps/web/src/reading/readingDocx.ts:136-138, readingDocx.test.ts:60-65).

Existing-document paper preservation checked: apps/web/src/export/docxXml.ts:567-573 now resolves doc.paperSize, then A4, then template default; apps/web/src/app/MatterWorkspace.tsx:1232 defaults a missing stored size to A4; app export passes the stored pick (useExport.ts:165-171,260); new drafts still take the template default (legal) via NewDraftForm.tsx:110,234-237. No path found that moves an existing A4 document to legal.

New HIGH bugs introduced by the fixes: NONE found.

Verdict: all earlier HIGH/MEDIUM findings for l2/q7-legal-default are FIXED.
