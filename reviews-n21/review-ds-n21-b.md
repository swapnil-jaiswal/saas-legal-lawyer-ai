Review: n21/p7, n21/q1, n21/q2, l2/q3..q7 (DeepSeek), fresh read-only clone ~/arzi-build/r21/ds-review-b
Diff read: `git diff origin/main...origin/<branch>`; merge-base c51462d8 for all eight.
Method: static review (fresh clone has no node_modules; nothing installed). I read every changed file, the new tests and the call paths the changes touch; no suite was executed. Where a claim below says "test does X" it is read from the test source.

============================================================
n21/p7-summary-focus  —  Verdict: CHANGES NEEDED
(1 MEDIUM, 2 LOW)
============================================================
Works:
- Relay: focus accepted only on reading_summary and on a summary join; any other task carrying focus is 400 (reading.ts:143-160, 170-171). Without focus userText, tool schema and parse are byte-for-byte today's (reading.focus.test.ts covers all three).
- Client: focus is masked with the preview's own map (maskQuestion) and re-read with findUnmasked before any POST; refused focus_too_long before approval (readingClient.ts:150-157); covered by readingClient.focus.test.ts (surname not in sent focus).
- ratio heading: schema enum only when ratio flag set; result parse, note writer, screen order and en+hi labels all updated; existing stored summaries unaffected.

Findings:
1. MEDIUM — apps/web/src/reading/readingClient.ts:153-154 and apps/relay/src/routes/reading.ts:146. The 300-character cap is checked on the RAW focus before masking, but the relay checks the MASKED string it receives. maskQuestion replaces a short name with an 11-character token ("[[PARTY_1]]"), so a 250-300 character focus that names a party two or three times (e.g. "Ram" 3 chars -> 11 chars, +8 each) passes the client, is masked to >300 characters, and the relay refuses the whole summary with a bare 400 bad_request. The panel's maxLength=300 has the same blind spot and canConfirm does not check the masked length. Fix: after `maskedFocus = maskQuestion(...)`, refuse with `focus_too_long` when `maskedFocus.length > MAX_FOCUS_CHARS` (and mirror it in ReadingPanel's canConfirm, which already computes `shownFocus`), and add a client test: focus of 295 characters that repeats a 3-letter registered name past the cap must be refused before `approve`, not sent.
2. LOW — apps/web/src/features/reading/ReadingPanel.tsx (preview key, around :336-341). `focus` is not part of the preview stamp, so editing the focus after Preview keeps Confirm enabled and sends a focus that was never previewed. It is still masked on screen (shownFocus is live), so this is a preview-completeness gap, not a leak. Fix: add `focusText` to the stamp (or accept and note it).
3. LOW (test gap) — apps/web/src/features/reading/ReadingPanel.focus.test.tsx. No case that a focus consisting only of spaces/control characters is left out of onRun, nor that Cancel clears it (both behaviours exist). Fix: one test each.

============================================================
n21/q1-counter-affidavit  —  Verdict: APPROVE
(1 LOW)
============================================================
Works: definition is well formed, registered (17 definitions; doctypeWiring count bumped), i18n keys for title/short/section titles are the slugs the UI actually derives (`Para-wise reply to the writ petition` -> sections.title.para_wise_reply_to_the_writ_petition), interviewKey `deponent_authority` is in the registry's allowed set, layout/verification/sworn pattern matches `replication`, limitationCheck false, unconfirmed. Test file is thorough.

Findings:
1. LOW — packages/core/src/hiddenWords.ts:57 (REQUEST_WORDS). Adding `preliminary submissions para wise counter affidavit` is right for protecting the new doctype/section keys, but `onlyCommonWords` refuses to hide any phrase whose every word is a request word, so an advocate can no longer hide names made of them: a school or office called "Wise School" (Wise+School), "Counter Book Shop", "Affidavit" etc. now fail with `common_word`. Fix: add only the multi-word phrases the request actually carries ("preliminary submissions", "para wise reply", "counter affidavit") to the exact-phrase test and leave single words like wise/counter out of the per-word exemption (or add a test pinning "Wise School" as still hideable).

============================================================
n21/q2-interim-abatement  —  Verdict: CHANGES NEEDED
(1 MEDIUM, 2 LOW)
============================================================
Works: interim_relief_application is well formed (application, prayer, application_affidavit), i18n title/short/section keys resolve, uses SIDES/MISC_QUESTIONS, numbering groups present; the pre-existing "every application asks a basis" test is extended with the new id (not weakened); substitution gets the abatement question.

Findings:
1. MEDIUM — packages/core/src/doctype.ts:47-53, 67-70 (`DocQuestionKind`, `DocQuestion.kind`, `DocTitleVariant`, `DocTypeDefinition.titleVariants`) with packages/core/src/doctypes/applications.ts:55-56, 109-110. No code anywhere reads `titleVariants` or `kind === 'yes_no'` (git grep over apps/ and packages/ finds only doctype.ts, applications.ts and its test). So on screen the substitution question renders as an ordinary free-text field, and answering "yes" never changes the title to "Application for substitution and for setting aside abatement". The branch adds contract surface with no consumer; the test only asserts the data literals. Also doctypeRegistry.check() does not validate either field, so a later typo in `titleVariants[].question` would be accepted silently. Fix: either wire it in this branch (a yes/no control for kind==='yes_no', and title selection in whatever reads a definition's title — buildCaseDocument/NewDraftForm/checklist), or drop the fields here and land them with the consumer; and add registry validation for them.
2. LOW — packages/core/src/doctypes/applications.ts:110-111. The variant title is English-only inside the definition; doctypeWords has no key for it. If the consumer keyed it by slug (`doctype.title.application_for_substitution_and_for_setting_aside_abatement` or `sections.title.*`), Hindi would fall back to English. Add the en+hi catalogue entry with the consumer.
3. LOW — packages/core/src/basisBeforeExport.check.test.ts:381. The list of application ids is hand-maintained, so the next application added to applications.ts is skipped by this "every application" test unless someone remembers. Fix: derive it from APPLICATION_DEFINITIONS.

============================================================
l2/q3-citation-reports  —  Verdict: APPROVE
(3 LOW)
============================================================
Works: ACJ and LiveLaw move into CERTAIN_TOKENS (needed, ACJ/LiveLaw were previously unscannable); RD/ARC/ADJ were already AMBIGUOUS tokens, so the new tests for them are regression cover. `citationReport` classifies from citationKey, so dotted/spaced/lower-case forms agree. Neutral trailing bench is added to the scanner and canonicalised; normalization stays symmetric, so stored confirmations are re-keyed consistently at compare time (no key migration needed).

Findings:
1. LOW — packages/core/src/citations.ts:546-567. `citationReport`/`reportName`/`reportOfCitation` have no consumer outside their own test (exportGate's same-named local function is unrelated). Three exported aliases for one function is API stutter; keep one until a caller lands.
2. LOW — packages/core/src/citations.ts:539-540. REPORT_NEUTRAL_SPACED matches only `YYYY INSC n`, never the spaced High Court form the trailing-bench change is about (`2036 AHC 224293` / `2036 AHC 224293 DB`). If a spaced AHC citation is ever passed in it returns null. Fix: allow `[A-Z]{1,6}HC` in the spaced pattern too, or drop the two-regex split.
3. LOW — packages/core/src/citations.ts:134-137. NEUTRAL_TRAILING_BENCH accepts any 1-6 character [A-Z0-9] token after a dash or colon, so "2031:INSC:123 - 45 days" or "2031:INSC:123: DB" in running prose pulls " - 45" into the citation span (findCitations), and stripUnlisted then removes it. The negative lookahead prevents partial words but not digits or short capitals. Fix: require at least one letter and reject pure digits (bench codes are lettered: DB, LKO, AHC), and add a negative test with " - 45 days".

============================================================
l2/q4-pdf-split  —  Verdict: CHANGES NEEDED
(1 MEDIUM, 3 LOW)
============================================================
Works: grouping by application in joinPdfs, per-group page numbering from numberStart, per-group bookmarks; settings parse/store/default round-trip with onePerApplication default false; backward-compatible (absent -> false); rows carry the annexure's application; planFiling inherits the main application and treats blank/damaged names as the petition; tests read the output back with pdfjs.

Findings:
1. MEDIUM — apps/web/src/features/export/PdfJoinPanel.tsx:730-737 (naming of an over-limit file). `part: usedSettings.oneFile ? draftTitle : partNameOf(usedRows[entry.index])` was written for the "one file per part" mode where output index == row index. In onePerApplication mode the outputs are applications, not rows: (a) with the default oneFile still true it names the whole draft's title for a single application's file, and the advocate cannot tell which file is too big; (b) with oneFile off, entry.index indexes into usedRows and names the first rows (wrong part names). Fix: return the file name with each over-limit entry (finishedOverLimit already has outputs[].fileName) and show that, or map output index to the group's application label; add a panel test with two groups and a size limit where the second file is over.
2. LOW — apps/web/src/features/export/PdfJoinPanel.tsx:904-906. "One file for the whole filing" (default on) and "One PDF per application" are independent checkboxes. Ticking onePerApplication leaves oneFile checked; joinPdfs silently ignores oneFile, so the screen shows two contradictory choices both ticked. Fix: make them a radio pair (one file / one per application / one per paper) or force oneFile off/disabled when onePerApplication is on.
3. LOW — apps/web/src/features/export/PdfJoinPanel.tsx:363. The change stamp hashes rows as [key, kind, label, title, pages, bytes] but not `application`, so a change of grouping between Preview and Make is not detected as "settings changed while making" (settings are locked during the join, so this is only reachable if the matter changes in another tab). Add row.application to the stamp.
4. LOW — apps/web/src/export/pdfJoin.ts:329. The new file names `${stem}-${n}.pdf` in onePerApplication mode are indistinguishable from the existing per-part names when oneFile is off; two different runs (split vs per-part) produce the same names for different contents. Consider `${stem}-application-${n}.pdf` (or the application label) so a saved file says what it is.

============================================================
l2/q5-manual-citation  —  Verdict: CHANGES NEEDED
(2 MEDIUM, 3 LOW)
============================================================
Works:
- Privacy: the passage is hashed locally (sha256Hex(contextText(passage)) in core/checks.ts uses crypto.subtle, no network); ManualConfirmForm keeps it in local state only; the stored record is {authorityId, paragraphNumber, sourceUrl, passageHash, affirmed, confirmedAt} and nothing in the record or the matter carries the text. matterOps passes authorities through untouched. sanitizeManualConfirmations drops damaged records without throwing.
- URL: isHttpsSourceUrl requires https:, a hostname and no credentials, refuses line breaks; applied on write, on stored read (cleanRecord), and in exportGate via sanitize; the link is rendered with target="_blank" rel="noopener noreferrer" after that validation, and React escapes the text. No dangerouslySetInnerHTML.
- Export gate: maskManualCitations blanks the span (keeps offsets), then stripUnlisted runs again, so a paragraph that also holds other unlisted citations still blocks (exportGate.manual.test.ts:61). Parser update keeps the per-file unlisted count right: stripUnlisted counts a listed-but-unmarked plain citation as `unmarked`, so subtracting manualPlain/manualPlainHere from the unlisted count (useAuthorities.ts:995, 1131) is correct, not double counting (I checked this against citations.ts:518-547).
- runChecks makes no lookup for an entry with empty ikDocId and labels it not_checked, never checked.

Findings:
1. MEDIUM — apps/web/src/app/useAuthorities.ts:1742-1746 (with :986-995, :1105-1112) and packages/core/src/exportGate.ts:196-204. confirmManually looks up an existing authority by citationKey alone. If the advocate types a citation that already matches an Indian Kanoon authority (the normal failed case: `found_details_differ` or quotation differs), that existing entry gets `manualConfirmation` attached. From then on manualIds contains it, the snapshot gate drops all its check rows and occurrences (rows.filter, gateOccurrences.filter), the per-file gate removes its rows, and exportGate's manuallyConfirmed(m) treats it as confirmed — so an IK-backed citation with a definite finding (the rule "a definite finding never opens the gate") passes download and export. Fix: in confirmManually refuse to attach to an entry whose authority.ikDocId is non-empty (tell the advocate to use the IK entry), and in manuallyConfirmed (exportGate) and the useAuthorities manualIds loops require `entry.authority.ikDocId.trim() === ''` (or source === 'manual') alongside the valid record.
2. MEDIUM (test gap) — there is no useAuthorities-level test for confirmManually or for the gate changes: no test that the passage text / its bytes appear nowhere in the saved matter and that no fetch is issued when confirming, no test for the IK-authority collision above, no test that a plain manual citation plus another unlisted plain citation keeps the gate closed. Fix: add useAuthorities tests (fake store + fetch spy) covering: confirm -> matter entry holds passageHash of 64 hex and no passage substring, fetch not called; gate frozen with only the manual citation; gate closed with manual + another unlisted; manual typed citation matching an IK entry leaves that entry's rows blocking.
3. LOW — packages/core/src/manualCitation.ts:88-91. "latest wins" compares `earlier.confirmedAt > record.confirmedAt` as strings, but ISO_DATE_TIME allows offsets (`+05:30`) as well as Z, so local-offset timestamps compare wrongly against Z ones. Compare parsed Date values (or require Z).
4. LOW — apps/web/src/features/authorities/AuthoritiesPanel.tsx:522-537. The section that wraps the open button carries `aria-label={t('authorities.manual.open')}`, the same string as the button: a labelled region announced with the same name as its only control reads twice as "Confirm a judgment by hand". Move the label to the form heading (it is already labelled by its own heading) or drop the aria-label on the section.
5. LOW — apps/web/src/features/authorities/ManualConfirmForm.tsx:150-163. When the form is opened with citation="" the citation field is the first thing focused only after a failed submit; on open it is empty and required only via the submit handler (no required/aria-required). Add a required marker / aria-required and assert it in ManualConfirmForm.test.tsx.

============================================================
l2/q6-defects-editable  —  Verdict: APPROVE
(3 LOW)
============================================================
Works: core defectSettings pure add/edit/enable/delete/parse/validate/serialize with limits, control stripping and per-entry drop; localStorage store with safe failure, useSyncExternalStore subscription, reset helper; backup carries defectChecks optionally and an older file opens as before (checkPayload accepts absent, rejects malformed); restore saves only when present; matterOps keeps `own_defect:<id>` ticks and still drops malformed ones; checklist panel appends own checks after built-ins, own tag, title+description in the label; i18n en+hi and Hindi test; the export panel filters disabled built-ins without touching the shipped entries. DEFECT_SETTINGS_STORAGE_KEY does not trip secret_assignment ("arzi.defectChecks" reads as words).

Findings:
1. LOW — apps/web/src/features/settings/DefectChecksSettings.tsx:83-85, 110-116. `commit` silently discards an invalid next state, and `saveEdit` closes the editor regardless: a description pasted over MAX_OWN_DESCRIPTION (2000) or a title that cleans to empty makes editOwnCheck return the unchanged settings, commit saves nothing, editingId is cleared and the advocate's edit is lost with no message. Fix: have saveEdit check the result changed (or validate first) and keep editing with an alert like `addError` does.
2. LOW — apps/web/src/lib/defectSettingsStore.ts:63-88. No `storage` event listener: settings changed in another tab are not picked up (the cached snapshot stays), so the export panel and checklist in this tab keep the old switches. Add a window 'storage' listener on the key that calls reloadDefectSettings, or accept and note.
3. LOW — apps/web/src/app/App.tsx:908-909. `saveDefectSettings(payload.defectChecks)` runs before `restoreBackup` finishes; if the restore then throws (e.g. quota or store refused) the device's defect settings have already been replaced by the file's. Move the save after restoreBackup succeeds.

============================================================
l2/q7-legal-default  —  Verdict: CHANGES NEEDED
(1 MEDIUM, 1 LOW)
============================================================
Works: template defaultSize is legal with A4 still in options; docxXml.paperSpec falls back to A4 before the template default when doc.paperSize is absent, so a stored document without a size keeps A4 (docxXml.test covers the header/footer too); MatterWorkspace initialises paperSize as `initial.meta.paperSize ?? 'A4'` so the picker and the printed paper agree (MatterWorkspace.test covers select + pgSz); NewDraftForm still lets the advocate pick A4 and records ownPaper; drafts.ts requires a stored paperSize to be A4/legal, so existing drafts all have one.

Findings:
1. MEDIUM — scripts/release-build.mjs:194 (not touched by the branch) plus samples/matters/expected/*/word/document.xml and sha256.txt. The four sample matters carry NO paperSize, so they are exactly the "existing document with no stored size" shape that the branch says must stay A4. But release-build stamps `paperSize: template.paper.defaultSize`, which is now legal, so docxXml never reaches its A4 fallback for them and the byte-level oracle (the expected docx files) moved from A4 to legal in this branch. Consequence: the release check no longer proves the rule it was meant to protect — a regression that put an unsized document back on the template default would leave the expected files legal and stay green — and four expected fixtures churn for a change that is supposed to affect only new documents. Fix: in release-build pass the document's own paperSize only when the matter has one (omit/undefined here), keep docxXml's A4 fallback, and revert the expected document.xml + sha256.txt changes; then `npm run release-check` shows existing samples byte-identical. If the samples are instead meant to model new drafts on the new default, add a separate sample for that and say so in the commit message (the current message only says "Update release-check expected files").
2. LOW — apps/web/src/reading/readingDocx.ts:136. It stamps `paperSize: template.paper.defaultSize` on the document it builds for reading, so every read docx is described as legal paper. Harmless today (the reading path does not print paper), but it is a second place that equates template default with the document's paper; pass undefined or the docx's own sectPr size.

------------------------------------------------------------
Branch order reviewed and verdicts:
  n21/p7-summary-focus       CHANGES NEEDED (1 MEDIUM, 2 LOW)
  n21/q1-counter-affidavit   APPROVE          (1 LOW)
  n21/q2-interim-abatement   CHANGES NEEDED (1 MEDIUM, 2 LOW)
  l2/q3-citation-reports     APPROVE          (3 LOW)
  l2/q4-pdf-split            CHANGES NEEDED (1 MEDIUM, 3 LOW)
  l2/q5-manual-citation      CHANGES NEEDED (2 MEDIUM, 3 LOW)
  l2/q6-defects-editable     APPROVE          (3 LOW)
  l2/q7-legal-default        CHANGES NEEDED (1 MEDIUM, 1 LOW)
