# Recheck: n21/join-2...l2/fix-j2-questions

1. FIXED — filed_under from matter.docAnswers is read by the shared reader.
   - packages/core/src/filedUnder.ts:19-20 reads docAnswerOf(m.docAnswers, FILED_UNDER_KEY) first, and lines 21-31 still fall back to the older locations (interview answer, caseDetails, answered question) for drafts saved before the panel.
   - packages/core/src/buildDocument.ts:253 uses filedUnderAnswer for the UNDER heading (and placeholder warning).
   - packages/core/src/exportGate.ts:447-448 uses the same filedUnderAnswer for filed_under_missing, so the gate now passes when the panel saved the answer and still blocks when it is empty.

2. FIXED — appeal_late is shown in DocQuestionsPanel and drives the condonation suggestion.
   - packages/core/src/doctypes/appeals.ts:116-117 sets interviewKey: null and kind: 'yes_no', so DocQuestionsPanel.tsx:73 no longer filters it out and renders it as yes/no radios.
   - packages/core/src/doctypes/appeals.ts:223-225 reads appeal_late from matter.docAnswers (boolean or typed yes/no string) before falling back to the older interview/question locations, which preserves previously saved drafts.
   - apps/web/src/features/doctype/DocSuggestions.tsx:12 now includes docAnswers in its matter pick, so suggestedApplicationsFor receives the panel's answer and shows condonation of delay only when late.

New HIGH bugs: none found in this diff. Older drafts still resolve filed_under and appeal_late through the fallback paths; no privacy or data-loss change; the export gate still blocks on a missing filed_under.

Verdict: APPROVE
