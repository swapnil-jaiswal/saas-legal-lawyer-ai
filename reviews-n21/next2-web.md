# Review 2, web (l2/review2-web)

Range reviewed: `git diff origin/main 79b399df -- apps/web/src apps/relay/src`
(`79b399df` is the tip of `origin/l2/next-refresh`; `apps/relay/src` has no changes in this range.)
Read-only review. Every finding below was reproduced by running code in a throwaway test outside the repository
(scratch tests importing the reviewed modules, not committed). No product or test file was changed.

## Findings

### 1. HIGH - Download saves the wrong file when the document is switched while a margin save is running
File: `apps/web/src/app/MatterWorkspace.tsx:1671-1697` (`requestExport`), `:1623-1627` (wake effect), `:1782` (`rawOnExportRef`).
Input: petition document shown, a margin edit is still being written (`pendingMarginByDoc['petition']` pending). Press Download (captures `documentId = 'petition'`), then change the Document selector to stay before the save settles.
What happens: `requestExport` awaits the captured document's promise, then only bumps `marginExportTick`; the effect calls `rawOnExportRef.current?.()`, which is the newest render's `rawExporter.onExport` for the document shown NOW (`stay`). Reproduced with the real `MatterWorkspace` harness: one file is saved and its Word XML reads "Civil Misc. Stay Application No." even though Download was pressed on the petition. The captured `documentId` is used only to find the pending promise, not to choose the export action.
What should happen: the export that runs after the wait must be the export for the document captured when Download was pressed (or the press must be refused if the document changed).
One-line fix: capture the per-document export callback with the request (keyed by `documentId`) and call that in the wake effect instead of `rawOnExportRef.current`.

### 2. HIGH - Legacy Filed under answer in the interview is sent to the model in clear, with names and phone numbers
File: `apps/web/src/drafting/docAnswerNames.ts:65` (and `:46`), through `packages/core/src/docAnswers.ts:47-61` (`docAnswerFreeTexts`), while `packages/core/src/filedUnder.ts:37-40` reads `interview` key `filed_under`; maps are built at `apps/web/src/app/useDrafting.ts:535,611` and `apps/web/src/drafting/runSection.ts:78`.
Input: a draft whose old answer is in `matter.interview` (`[{ key: 'filed_under', answer: 'Section 151 CPC, contact Zorvan Quillfeather 9876543210' }]`), `matter.docAnswers` empty. Reproduced by building the outgoing section request with `withDocAnswerHidden` as the map: `docAnswerFreeTexts` returned `[]`, the map held only the registered party, and the built body JSON carried `"answer":"Section 151 CPC, contact Zorvan Quillfeather 9876543210"` in clear (name and phone unmasked).
What happens: the definition's `filed_under` question has `interviewKey: null`, so `docAnswerFreeTexts` only reads `docAnswers` for it and skips every `matter.interview` entry; `toPromptMatter` sends all of `matter.interview`. So this legacy answer is never scanned for names, contacts or (for cause-title types) the suit number. `filedUnderAnswer`, the gate and `possibleNamesInSend`/`suggestedInSend` all agree it is an answer of the draft, yet the mask map never sees it.
What should happen: the interview entry keyed `filed_under` (a question key with `interviewKey: null`) is scanned by `withDocAnswerHidden`, `docAnswerNamesNotInRegister` and `possibleNamesInSend` exactly like the `docAnswers.filed_under` text, so the name and phone become tokens and the reply is unmasked with the same map.
One-line fix: in `docAnswerFreeTexts` (or the callers) also read `interview` entries whose `key` equals `question.key` when `question.interviewKey` is `null` (or scan every `matter.interview` free-text answer in `withDocAnswerHidden`).

### 3. MEDIUM - Repair link for Required answers / Filed under leaves focus on the step heading on a laptop
File: `apps/web/src/features/export/ExportChecks.tsx:242-305` (`focusQuestion`, `runRepair`), with `apps/web/src/app/MatterWorkspace.tsx:1178-1184` (`onExportRepair` returns for `entry` with no fold) and `apps/web/src/features/entry/EntrySteps.tsx:177-212` (step-change effect focuses the pane heading).
Input: laptop width (`wide = true`), Brief last on Court and counsel, injunction draft with an empty required Court answer; press the repair button of `required_answer_missing` (same path for `filed_under_missing`). Reproduced by rendering the real `EntrySteps` + `DocQuestionsPanel` + `ExportChecks`: after the click the Questions pane opens, but `document.activeElement` is `H2#step-questions-heading`, not the empty `textarea` (the phone path does focus the textarea; the language does not change this).
What happens: `focusQuestion` clicks the Questions row in the rail to make the hidden pane current; the step change triggers `EntrySteps`' reveal effect, which focuses the step heading after `focusQuestion`'s polling loop has focused the field, stealing focus. On a phone the fold-button path has no reveal effect and works.
What should happen: the repair lands the keyboard on the first empty required answer / Filed under field on both laptop and phone, in English and Hindi; focus never ends on a heading or a hidden field.
One-line fix: after the pane is current, focus the target in an effect that runs after `EntrySteps`' reveal (or have `onExportRepair` set step `questions` with a reveal target that EntrySteps focuses last), clearing the heading focus when the repair owns it.

### 4. MEDIUM - Clearing a stored Court, Bench or Case number on an injunction draft removes the field mid-edit
File: `apps/web/src/features/matter/CaseDetails.tsx:160-162` (with groups at `:229-232`).
Input: `CaseDetails` with `docType = 'injunction_application'`, stored `details = { court: 'Invented Court' }`; press Change and clear the text box. Reproduced with the real component: after clearing, `queryByRole('textbox', { name: 'Court' })` is null.
What happens: the filter `!CAUSE_TITLE_DETAIL_FIELDS.includes(field) || needed.has(field) || !isBlank(field)` drops the field the moment its value becomes empty; the input unmounts while focused, and with no value stored the optional field never comes back, so the advocate cannot type a replacement Court/Bench/Case number (the same applies to Bench and Case number).
What should happen: a stored optional cause-title detail stays visible and editable while it is being edited/cleared (as the comment says, nothing the advocate typed may disappear), and only a blank field they are not editing is hidden.
One-line fix: keep the field when `editing?.field === field` (or when the input was focused at blank), i.e. add `|| editing?.field === field` to the filter.

### 5. MEDIUM - `whenSettled` / `goAgain` waiters are dropped on unmount without settling, and survive an account change
File: `apps/web/src/app/navHistory.ts:527-532` (cleanup), `:388,393-397` (`goAgain`/`whenSettled` push), `apps/web/src/app/App.tsx:1163-1178` (the queued `ask`) and `:1086-1094` (account change clears `heldRef` but not nav waiters).
Input: a refused Back/Forward starts `returnToShown()` and queues a `whenSettled(ask)` waiter (or a `goAgain` waiter) while the move is in flight; then either unmount the hook, or (as an account switch does) rerender `AppScreen` with a new `sessionSub` without unmounting the hook. Reproduced at the hook: after unmount the queued `whenSettled` callback never runs and the `goAgain` promise is still unsettled after 50 ms; after a rerender the waiter survives and runs later with the old closure.
What happens: cleanup assigns `expectWaitersRef.current = []` without calling or resolving anything, so a waiting `goAgain` promise hangs forever and a queued question is silently lost. On an account change the hook stays mounted, so the old account's `ask` closure (old workspace guard/proceed) runs when the pop or 1 s timer lands; `App.tsx` clears `heldRef`/`pendingOpenId` for the new session but nothing cancels the queued `ask`.
What should happen: unmount settles every waiter (`goAgain` resolves false, `whenSettled` runs or is explicitly cancelled), and a queued `ask` is discarded when the session/draft it was created for changes, like `switchSeq` does.
One-line fix: in the cleanup, drain waiters with a false result / cancel flag instead of dropping them, and gate `ask` on a session/open-draft token captured when it was queued.

## Checked and found right

- Ran the nearest existing suites at `79b399df`: Hindi Shusha hook/toggle/caret/fix/tail and wiring tests, `ExportChecks.test.tsx`, `CaseDetails` (English and Hindi), `stepStatus.test.ts`, `SendPreview.possibleNames`/`docAnswers`, `restoreBackup.paperSizeMerge`, `navHistory` (base, review25, review27) and `App.openQuestion25`: 180 tests, all passed.
- `navHistory.ts`: `endExpect` splices waiters once (no double run); timer lapse clears the expectation and runs waiters once; `goAgain` during an in-flight `returnToShown` waits and replays by position, including the closed-sheet entry (`stepsTo` sheet handling) and the hash/sheet verification; a refused Back with the question held replays from the captured target rather than the newest refused move.
- MatterWorkspace margins: typed value, failed save alert, retry, two changes with first failing, download using last saved margins, and per-document failure isolation all behave as their tests assert (apart from finding 1).
- ExportChecks: phone repair focus reaches the first empty required field; `shownLabel` and `docQuestionName` were compared over every question of every definition in English and Hindi (0 mismatches), so the label matching for required answers and Filed under is right in both languages; all three repair targets (`required_answer_missing`, `filed_under_missing`, `refs_missing`) have catalogue words.
- Name hiding: `suggestedInSend`, `possibleNamesInSend` and the request map all use `docAnswerFreeTexts` for answers plus interview-linked topics; the preview map (`useDrafting`) and `runSection` rebuild the same map from the same `basedOn` matter snapshot and unmask the reply with it; confirmed-fact filtering matches between the map and possible names. No leak found there apart from finding 2.
- `restoreBackup.ts`: paper-size normalization keeps device size, takes remote size when the device has none, A4 only when neither has one; the note lists exactly those titles; explicit A4 follows the merge rule; same-record comparison includes paper size; deleted-draft resurrection uses the version bump; a refused write retries on the fresh record. Existing paper-size tests pass and the deleted/two-tab paths read correctly.
- `CaseDetails.tsx` / `stepStatus.ts`: injunction hides court/bench/caseNumber blank fields and keeps every needed field; other types keep all nine; the gate (`neededCaseDetailsFor`) and step status agree on which fields count (apart from finding 4's edit-time unmount).
- `useHindiShusha.ts` / `useHindiSound.ts`: typing in the middle of existing text was exercised for both hooks (repo middle-text tests for Shusha; an extra scratch test for Sound converting a word in the middle and then a second word before the suffix); both convert on space/focus-out, undo one conversion with Ctrl+Z/Backspace, reset the base to the active field's value when turned on, and the App wrappers keep the two modes mutually exclusive; switching by shortcut while a field is focused is handled.

## Not checked

- No Playwright/e2e run (PORT none) and no browser-native undo stack check across a mode switch (jsdom cannot prove the browser's own undo behaviour).
- No full-suite, `tsc`, or `eslint` run (read-only review, no source files changed); `node scripts/privacy-check.mjs` passed with 0 findings.
- Other files in the range were read but not deeply exercised: `PdfJoinPanel.tsx` changes, `DocQuestionsPanel.tsx` defaultAnswer/guidance, `BackupPanel.tsx` note rendering, `LanguageSettings.tsx`, `oldDrafts` fixtures.
- No Word/Windows check (rule: XML only here); no check of `apps/relay/src` because the diff is empty.
