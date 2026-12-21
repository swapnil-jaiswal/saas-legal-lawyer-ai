# Review of l2/next (next-deepseek)

VERDICT: the injunction changes are mostly sound but the gate lets invisible-only answers through, and Shusha corrupts dates, existing Devanagari text and undo/backspace typing; these need fixing before merge.

All probes were local, untracked and are not committed. Every finding below is CONFIRMED by a probe run against this branch; the probe scripts were deleted afterwards.

## Findings

### F1 HIGH - exportGate.ts:412-420 (requiredQuestionGaps), buildDocument.ts:331-334
Input: injunction draft with `docAnswers = { court: '\u200b', suit_number: 'Original Suit No. 17 of 2031' }` (or suit_number `'\u200c'`).
What happens: `required_answer_missing` reports `pass`, `canExport` is true, and the built document prints a court heading that is only a zero-width space (typedAnswer trims with `String.prototype.trim`, which keeps U+200B/U+200C/U+200D/FEFF).
What should happen: an answer with no visible character blocks export the same way spaces do.
Fix: strip invisible marks (`[\u200b-\u200d\u2060\ufeff]`) before the emptiness test in requiredQuestionGaps and typedAnswer (and reject non-string answers there).
CONFIRMED by probe (spaces block; zero-width passes).

### F2 HIGH - exportGate.ts:99-105 and buildDocument.ts:189-192 (sectionHasText via sectionsWithoutText / blocksWhenEmpty)
Input: injunction draft where `prima_facie_case` (also `balance_of_convenience`, `irreparable_injury`) holds one paragraph `'\u200b'` (or `'\u200c\u200d\ufeff'`).
What happens: `sections_missing` is `pass`, `canExport` is true, and the section prints its heading with a zero-width paragraph, so one of the three Order XXXIX conditions passes the gate with no text.
What should happen: all three marked `blocksWhenEmpty` block while their text has no visible character, exactly as with `'   '`.
Fix: use one `hasVisibleText` helper that removes zero-width marks and trims, in sectionHasText, the printOnlyWithText check (buildDocument.ts:542) and requiredQuestionGaps.
CONFIRMED by probe (`'   '` blocks, `'\u200b'` passes; same for all three sections).

### F3 HIGH - hindiShusha.ts:392-396 (moveReph tail), 69 ('/' key), 270-285 ('.' rule)
Input: `shushaToUnicode('01-04-2031')`, `('1/2/2024')`, `('2020-21')`, or the convert button on `'Order dated 01-04-2031, Section 151 CPC'`.
What happens: every leftover `'-'` becomes `'र्'` (`01र्04र्2031`, `2020र्21`) because the final moveReph loop converts any `'-'` even when it never matched a consonant; `'/'` maps unconditionally to `'्र'` (`1्र2्र2024`). Via the convert button the changed field is stored without an undo record (useHindiShusha.ts:169 `undoOf.current.delete(field)`), so the corrupted date cannot be taken back.
What should happen: a hyphen or slash between digits, or not typed as a Shusha reph after a consonant, stays a plain character, like the existing digit exception for `'.'`; converting a field should be undoable once.
Fix: make moveReph emit `र्` only for markers it actually moved (leave unmatched `'-'` as `'-'`), give `'-'` and `'/'` the same digit-adjacent passthrough as `'.'`, and keep the undo record for convertField.
CONFIRMED by probe (`01-04-2031` -> `01र्04र्2031`, `1.5.2024` stays, `shushaEdit('01-04-2031',10)` corrupts, `CONVERTFIELD` corrupts the date).

### F4 HIGH - useHindiShusha.ts:219-222 (delete branch resets base to whole field)
Input: Shusha on, empty field: type `ikta`, Backspace (`inputType deleteContentBackward`), type `ikta`, type space, blur.
What happens: the field stays `'ikta '` even after blur; baseOf became `'ikt'`, so shushaCommit's `typedHere` (hindiShusha.ts:535) sees the word starts before the changed span and never converts it. Fixing any typo with Backspace leaves the word as Latin keys permanently.
What should happen: after the delete the word still converts (`'किता '`).
Fix: after a delete, set base to `beforeCaretWord(field.value, caret)` (or the start of the touched word), not the whole `field.value`, so the edited word remains inside the changed span.
CONFIRMED by probe with InputEvent inputType set (`BS real after space: "ikta "`, after blur `"ikta "`).

### F5 HIGH - hindiShusha.ts:257-266 (comma/nukta on existing Devanagari), 392-396, plus hook converting non-key words
Input: Shusha on, type `'राम-सीता '` via a keyboard/IME that delivers insertText (phone keyboard or compositionend followed by input), or `'क़, '`, or paste `'क,'` and press Convert (`shushaToUnicode('क,')`, `('क़,')`).
What happens: existing Unicode Devanagari is rewritten: `'राम-सीता '` -> `'रार्मसीता '`; `'क,'` -> `'क़'` (a plain comma adds a nukta to an existing क); `'क़,'` -> `'क,'` (the second-comma rule strips an existing nukta). Composition during typing is skipped, but the next input/space after compositionend converts the composed word and corrupts it the same way.
What should happen: already-Unicode Devanagari text is left exactly as typed, as the hostile test claims ("leaves already-Devanagari text as it is").
Fix: remember which code points came from Shusha key tokens and apply nukta/comma/reph rules only to those (never to passthrough Devanagari), and never strip a pre-existing nukta.
CONFIRMED by probe (hook: `IME devanagari hyphen: "रार्मसीता "`, `"क, "`; pure: `"क," => "क़"`, `"क़," => "क,"`).

### F6 MEDIUM - useHindiShusha.ts:250-251 (restore sets base to record.baseBefore)
Input: type `iktaba ` -> `किताब `; Ctrl+Z -> `iktaba `; then type the next word `p~ `.
What happens: the field becomes `'किताब पत्र '` - the undone word is converted again because baseOf was restored to `''`, so the whole restored word lies inside the changed span and matches typedHere.
What should happen: the restored keys stay `iktaba` and only the new word converts (`'iktaba पत्र '`).
Fix: after restoring, set baseOf to `beforeCaretWord(restoredText, restoredCaret)` so the restored word is not re-read.
CONFIRMED by probe.

### F7 MEDIUM - useHindiShusha.ts:136-158 with hindiShusha.ts:535 (typedHere requires the whole word inside the changed span)
Input: field has converted `'राम '`; put caret after `र` and type `a`; or select part of a converted word and type over it.
What happens: the inserted key stays Latin inside the word (`'रaाम '` even after blur), because the word starts before the changed span and shushaCommit refuses to convert it; selection replacement inside a converted word leaves mixed text the same way.
What should happen: typing into a word at any caret position converts the typed keys (at least the new ASCII run) or the touched word, as normal typing does.
Fix: mark the word containing the change as touched and convert it (converting only the newly typed run or a word with existing Devanagari passthrough), instead of requiring `index >= startCp && wordEnd <= endCp`.
CONFIRMED by probe (`MID typed in word: "रaाम "`, after blur unchanged).

### F8 MEDIUM - apps/web/src/drafting/docAnswerNames.ts:18,40 (regression against origin/n21/release)
Input: injunction answers `subject_matter = 'Plot mortgaged to State Bank of India under the Negotiable Instruments Act, held by Mirel Tandakar'`, `docAnswerNamesNotInRegister` / `withDocAnswerHidden`.
What happens: on l2/next the suggested names are `["Negotiable Instruments", "Mirel Tandakar"]` and the mask hides "Negotiable Instruments"; on origin/n21/release the same probe suggests only `["Mirel Tandakar"]`. l2/next is missing release commit 0bb54e53 ("keep legal and institution phrases in clear in doc answers") because its earlier release merge was stale, so the new injunction answers that name statutes or forums are over-masked and the send preview asks the advocate to hide a statute.
What should happen: legal and institution phrases stay in clear as on origin/n21/release; only personal names and numbers are masked.
Fix: bring the LEGAL_OR_INSTITUTION_WORDS / personNameRuns filter from origin/n21/release into docAnswerNames.ts (merge that commit).
CONFIRMED by probe run in this worktree and in a worktree at origin/n21/release.

### F9 LOW - useHindiShusha.ts:244-256 (Backspace undo ignores the caret)
Input: type `rama ` -> `राम `; put the caret at 0; press Backspace.
What happens: the whole field is restored to `'rama '` instead of deleting the character before the caret.
What should happen: Backspace only deletes at the caret; the one-step undo fires only when the caret is at the end of the conversion (or on Ctrl+Z).
Fix: check that the caret/selection touches the converted text before treating Backspace as undo.
CONFIRMED by probe (`BSundo after backspace at start: "rama "`).

### F10 LOW - hindiShusha.ts:270-285 ('.' at the start of a field or after '..')
Input: `'.'`, `'.5'`, `'...'`.
What happens: `.` -> `।`, `.5` -> `।5`, `...` -> `.।`. A leading full stop becomes a danda because only a previous digit is exempted.
What should happen: a full stop with no preceding letter stays a plain '.' (as after a digit it already does).
Fix: treat the start of the field as non-letter for the digit exemption (`previous === undefined` -> plain '.').
CONFIRMED by probe.

## Checked and found correct

- Injunction provision: default prints `UNDER Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908` exactly once; clearing prints `UNDER __________` once and blocks `filed_under_missing`; retyping prints the edited provision once; same in a Hindi draft, including after clearing.
- Suit heading: with the Delhi High Court template the typed court line and suit number replace the template court/case-number lines; no `HIGH COURT`, `Writ Petition` or template party wording appears in the cause title, body, memo-less parts, affidavit, verification or headings. Cause title prints Plaintiff/Defendant via partyLabels; affidavit opening, verification block and clause, prayer and signature carry no petitioner/applicant wording.
- Old injunction draft with no `docAnswers` builds (two `__________` court lines) and the gate blocks `required_answer_missing` naming Court and Suit number.
- Paragraph labels and verification range: with two affidavit paragraphs the labels are 1 and 2 and the clause says `paragraphs 1 to 2`; labels and clause use the same group.
- Other document types: built documents of all 18 existing definitions plus petition and stay are byte-identical to origin/n21/release with the same invented matter (probe diff empty); no other type gains a blocking condition or default provision.
- Personal text in the new answers: unregistered names ("Zorvan Lane", "Mirel Tandakar") and phone numbers are added to the mask map and sent only as tokens in both this branch and release (the statute over-masking is F8).
- Shusha mapping: comma at field start stays `,`; comma after क ख ग ज ड ढ फ gives the precomposed nukta letter and a second comma removes it; comma after य (`ya,`) and after a matra or halant is a plain comma; dot after digits in both digit sets stays `.` (`1.`, `१.`, `1.5`, `१.५`); dot after `..` replaces the danda; digits and existing plain Devanagari without hyphen/nukta-comma pass unchanged.
- Shusha UI and hook: store reads damaged/throwing storage as off; both modes stored on at load leaves Shusha on and turns by-sound off and saves it; Alt+H/Alt+J mutual exclusion; switching fields converts the pending word on blur; replacing a whole word converts; paste leaves pasted text unconverted and a following word converts; composition events are not converted while composing; Hindi and English toggle words exist. Existing tests for injunction, Shusha core, Shusha panel/store/modes and wiring pass (wiring test timed out once under parallel load, passed alone).

## Not checked

- Real browser/Playwright run on port 4410; hardware keyboard layouts, Android/iOS phone keyboards and real IME behaviour (probes simulated input events in jsdom).
- Real Word rendering of the docx, PDF join/annexure ordering, queue-runner tools, guide docs, and the non-injunction parts of the branch diff.
- Hidden-word suggestion behaviour for parties or hidden words named with the newly added request words (e.g. a party named "Injunction" or "Prayer").
- Whether the Hindi UI wording reads correctly beyond the key coverage tests, and any round-trip from Unicode back to Shusha keys (no reverse converter exists in the code).
