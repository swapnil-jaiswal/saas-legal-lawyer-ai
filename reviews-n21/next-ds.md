# Review of l2/next-refresh at 19944792 (diff 6d41e78d..19944792)

Verdict: no HIGH finding in the joined tree; English printing of all 18 existing document types is unchanged from 6d41e78d and no correct draft of any type is newly blocked (probe over every definition), but the joined injunction and warning pieces leave one missing default answer in the drafting request, one Hindi date numeral rule that does not follow the draft, one spaced party-list placeholder that lays the parties out differently, two stale guide/release statements, and three counter-affidavit verification-warning gaps, plus one wrong repair link.

## Findings

1. MEDIUM — packages/core/src/docAnswers.ts:34-35 (with packages/core/src/doctypes/applications.ts:107-108 and apps/web/src/app/useDrafting.ts:390)
   Input: injunction_application draft with docAnswers { court: "In the Court of the Civil Judge, Lucknow", suit_number: "Original Suit No. 17 of 2031" } and filed_under never edited (key absent). Probe: docAnswerLines(def, answers) returns only [{"question":"Court","answer":"..."},{"question":"Suit number and date of filing","answer":"..."}]; filedUnderAnswer returns the default "Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908" and the built file prints it as the UNDER line, but the drafting request's answers array (buildDocRequest: prompt.answers + docAnswerLines) omits Filed under entirely.
   What happens: the panel and the printed paper say the provision is prefilled, but the model drafting the sections is never sent it.
   What should happen: a question with defaultAnswer contributes its default when the answer key is absent (an explicit saved "" still means the advocate cleared it and stays omitted).
   One-line fix: in docAnswerLines, when value === undefined and question.defaultAnswer !== undefined, use question.defaultAnswer as the answer.
   CONFIRMED.

2. MEDIUM — packages/core/src/paperChoices.ts:173-179 (release note docs/RELEASES.md:212 and test packages/core/src/hindiDates.test.ts:508-514)
   Input: Hindi draft draftLanguage: 'hi', draftNumerals: 'devanagari', paperChoices.dateStyle: 'dmy_words', caseDetails.date = '2030-01-10'. Probe: formatPaperDate('2030-01-10', 'dmy_words', 'hi') returns "10 जनवरी 2030" (Latin digits).
   What happens: the Hindi month is applied but the draft's Devanagari numerals are not; for the same draft withDateFacts writes a date fact as "दाख़िले की तिथि (Date of filing): १० जनवरी २०३०।". The test at hindiDates.test.ts:508-514 locks in the Latin-digits output.
   What should happen: the words form of an app-written date uses the numerals the draft asks for, as the release note says ("Date facts the app writes and dates it writes in words use Hindi month names and the numerals the draft asks for").
   One-line fix: pass the draft's numerals into formatPaperDate and run applyNumeralScript on the Hindi dateInWords result.
   CONFIRMED.

3. MEDIUM — packages/core/src/parts.ts:20 (with line 25)
   Input: stay title override line "{{ parties }}" (with spaces) vs "{{parties}}", two parties named Zorvan Quillfeather and Mirel Tandakar, default template (partyLayout defined). Probe of buildPart('stay_title'): "{{parties}}" gives the party-list blocks ["1. Zorvan Quillfeather","…Petitioner(s)","VERSUS","1. Mirel Tandakar","…Respondent(s)"]; "{{ parties }}" gives one paragraph "Zorvan Quillfeather; Mirel Tandakar".
   What happens: LIST_LINE only accepts placeholders without spaces, so a spaced known placeholder goes through fillLine as an inline semicolon-separated string; the same happens to a spaced list line in memoOfParties (line 313).
   What should happen: "{{ parties }}", "{{ petitioners }}" and "{{ respondents }}" print the same list blocks as their unspaced forms, as the release note promises ("A placeholder with spaces inside its brackets is filled or reported like any other").
   One-line fix: change LIST_LINE to /^\{\{\s*(parties|petitioners|respondents)\s*\}\}$/.
   CONFIRMED.

4. MEDIUM — docs/guide/29-injunction-application.md:44 and 48-53, docs/guide/18-document-types.md:57, docs/RELEASES.md:201 vs packages/core/src/exportGate.ts:438-443 and packages/core/src/doctypes/applications.ts:132-135
   Input: injunction_application with required court and suit_number filled and ex_parte_ad_interim: true, urgency_and_ex_parte_relief absent/blank; or with injunction_prayer absent/empty; or with application_affidavit empty. Probe/gate: the first blocks sections_missing with detail ["Urgency and ex parte relief"]; the second and third block sections_missing with "Prayer" and "Affidavit in support".
   What happens: guide 29 says '"Urgency and ex parte relief" is optional. It prints only when it has text.' and its exhaustive "The download is blocked until:" list names only Court, Suit number, Filed under, the three conditions and the affidavit basis; guide 18 lists only Court/Suit number and the three conditions; release notes name only the three conditions. The code blocks an empty Prayer, an empty Affidavit in support, and an empty urgency/reasons section whenever ex parte is answered Yes.
   What should happen: the guide pages and release notes state the joined blocking rules (prayer and affidavit need text; ex parte Yes requires the urgency/reasons section), or the ex parte block is removed if the section is truly optional; commit 1e15fd15 says the block is intended, so the texts are stale.
   One-line fix: update the three documents' blocked lists and the "optional" sentence to match exportGate's blockingTitles and exParteReasonGaps.
   CONFIRMED.

5. MEDIUM — packages/core/src/counterAffidavitCheck.ts:39 (and 125)
   Input: counter_affidavit preliminary_submissions paragraphs ["\u200D", "Invented preliminary two."], para_wise_reply two ordinary paragraphs, verification "I verify paragraphs 1 to 2 are true." Probe: the built document prints only one preliminary paragraph with label "2: Invented preliminary two." (buildDocument skips the zero-width paragraph via hasVisibleText), but counterAffidavitVerificationWarnings returns [] because printedNumbers uses paragraph.text.trim() === '' and counts the invisible paragraph as printed number 1.
   What happens: a verification citing a paragraph number that the file does not print (number 1) is accepted without the warning, because the warning's blank test differs from the builder/gate visible-text test.
   What should happen: printedNumbers (and the verification text filter at line 125) use the shared hasVisibleText test, so only paragraphs that actually print count.
   One-line fix: replace `if (paragraph.text.trim() === '') continue;` with `if (!hasVisibleText(paragraph.text)) continue;` (and the same at line 125).
   CONFIRMED.

6. MEDIUM — packages/core/src/counterAffidavitCheck.ts:98-103
   Input: counter_affidavit with preliminary paragraphs 1-2 and para-wise paragraphs 3-4; verification "The contents of paragraphs 1, 2, and 5 are true." Probe: counterAffidavitVerificationWarnings returns [] (no warning).
   What happens: the Oxford-comma list parses 1 and 2, then after ", " the next token is "and 5"; NUMBER_AT fails and the loop breaks, so 5 is never added to spans and the stale number 5 is missed. "paragraphs 1, 2, 3 and 5" works; "1, 2, and 5" silently passes.
   What should happen: the stale number 5 raises the warning and names the numbers now printed ("Preliminary submissions: 1-2", "Para-wise reply to the writ petition: 3-4").
   One-line fix: before testing NUMBER_AT after a comma separator, consume an optional following and/&/और (or let LIST_SEP match `,\s*(?:and\s+)?`).
   CONFIRMED.

7. LOW — packages/core/src/counterAffidavitCheck.ts:24 (used at line 106)
   Input: counter_affidavit with paragraphs 1-4; verification "The contents of paragraph 5 of the writ petition are denied." Probe returns ["Preliminary submissions: 1-2","Para-wise reply to the writ petition: 3-4"] (false warning).
   What happens: OTHER_THING excludes Act/code/rules/orders/sections/articles/schedule/annexures but not writ petition/petition/plaint/complaint/suit, so a paragraph number that clearly belongs to another pleading is checked against this document. The file's own promise is "When it cannot be sure that a number belongs to a paragraph of this document, it says nothing".
   What should happen: no warning for a reference to a paragraph of the writ petition/plaint/complaint.
   One-line fix: add `writ\s+petitions?|petitions?|plaints?|complaints?|suits?` to the final noun group of OTHER_THING.
   CONFIRMED.

8. LOW — apps/web/src/features/export/ExportChecks.tsx:202 (with apps/web/src/app/MatterWorkspace.tsx:2443)
   Input: injunctive draft with Court and/or Suit number empty; the blocked "Required answers" row's repair link uses REPAIR_TARGET.required_answer_missing = 'sections'.
   What happens: the link goes to the Draft/sections stage, but the Court and Suit number question textareas are rendered by DocQuestionsPanel on the Brief entry stage's Questions step; the advocate reaches a screen without those fields.
   What should happen: the repair link opens the entry/Brief questions step where the required answers are typed.
   One-line fix: set required_answer_missing: 'entry' in REPAIR_TARGET.
   CONFIRMED.

## Checked and correct

- English printing unchanged and no new block: built a probe over every shipped definition (ALL_DEFINITIONS) with all sections filled and bases set, required answers filled, dates and appeal fields filled, parties and case details filled; bundled and ran the same probe against a clean 6d41e78d tree and against 19944792 (probe files under /home/swapnil/.hermes/cache/scratch, not committed). For all 18 types present at 6d41e78d the serialized block text and warnings were identical line for line, and gate statuses were identical (only new pass rows required_answer_missing and verification_numbers appeared; no pass/warn became block). The new injunction_application was not blocked on a valid draft. Old drafts fixture shapes (7 fixtures) also have no new blocks in the gate path checked by inspection.
- Masking (1): one mask map is built by withDocAnswerHidden from the register plus docAnswers plus confirmed facts and used for both preview/build and runSection unmask; suit_number is added whole (test in useDrafting.injunctionRelay: outgoing JSON masks SUIT and "17 of 2031", court stays clear); the 4071eb98 join fix (definition?.causeTitleQuestions) avoids reading a missing definition; facts with no document type still get fact text masked through the facts branch. No leak found in the paths inspected (App send preview, runSection, runExtract sends no docAnswers).
- Injunction required answers, three condition blocks, provision default printing/clearing, numbering run (body 1..5 continuous; prayer and affidavit own runs; verification names affidavit numbers) and print-only-with-text headings were probed and work as tested; the only gaps are findings 1 and 4.
- Backup restore with no paperSize (8): decryptBackup -> checkPayload normalizes copies before validateMeta, restoreBackup normalizes again before duplicate check and merge, WeakSet marks records for defaultPaperTitles, BackupPanel/App carry the note; direct restore and file import both go through these (only import path in apps/web is App importBackup; no other decrypt/restore caller exists). Wrong paperSize and damaged fields still refuse; input is not mutated. No gap found.
- Placeholders (4): spaced known template placeholders fill (court/parties in stay title) and unknown spaced placeholders block; single-brace detection reports "{ court }" and "{court}" while probe left "[sic]", "(1)", lone "{", "Suit No. 12 of 2026", "Amount {Rs 500}", and ordinary headings alone. Only the spaced list-line gap (finding 3) was found.
- Shusha typing (7): probe of shushaToUnicode and guide examples (ek,, -> एक,; k,, -> क,; k.. -> क.; 1.5/1./. unchanged; k. -> क।; kama/iktaba rows match guide chart exactly); cursor/caret tests, undo (Ctrl+Z/Backspace once, convert button once), paste (insertFromPaste leaves text), dictation/history/replacement inputTypes reset base, two fields keyed separately, and the two-mode coordinator (Shusha wins at load, turning one on turns the other off, storage event reconciliation) were inspected and match the guide page 30 and release notes.
- Hindi dates (6): date facts write Hindi label/month and draft numerals; dmy_words Hindi writes Hindi month; only the numerals gap in finding 2. Hindi joiners with visible Devanagari are true in hasVisibleText; blank/invisible document type answers and sections block in the gate and print BLANK_DETAIL/are dropped in the builder.
- Shusha guide page 30 and release notes comma/full-stop rules match the joined code and i18n strings; key chart rows match SHUSHA_HELP_SCHEME.rows.
- Full stop and comma examples in the release notes reproduce exactly (probe above).

## Not checked

- Full vitest and Playwright suites were not run (time); no TypeScript sources were changed by this review.
- Word rendering/PDF output was not inspected (XML/text-level probes only).
- Cross-device sync of drafts saved before paperSize and the relay/Drive side of masking were not probed beyond the shared functions above.
- Dictation insertion through the live React state path (no input event) was not exercised in a browser; only the hook's inputType handling and the existing tests were read.
