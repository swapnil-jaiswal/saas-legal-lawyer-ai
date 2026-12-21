# Review of l2/review2-core: core diff from origin/main to 79b399df

PIECE=review2-core, BRANCH=l2/review2-core, BASE=l2/next-refresh, commit 79b399df, PORT none.
Scope: `git diff origin/main 79b399df -- packages/core/src` without i18n files. Read-only review.
All findings below were reproduced with throwaway vitest probes outside the repo
(/home/swapnil/.hermes/cache/scratch/review2/probe*.test.ts); no repo file was changed except this one.

## Findings

### 1. HIGH: the new heading check misses template part headings and the index title, so a placeholder in them prints and the gate passes
File: packages/core/src/printedTexts.ts:269-313 (section headings only) and :384-405 (hard-coded printedBlocks list); compare packages/core/src/parts.ts:295 (`t.index.title` heading), :371-380 (`earlierProceedings` block heading), :382-384 (`alternativeRemedy` block heading), and packages/core/src/buildDocument.ts:860-865 (`titleHeading`).
Input: petition with a template whose `parts.earlierProceedings.heading = '{ court } EARLIER'` (or `index.title = '{ court } INDEX'`, or `parts.alternativeRemedy.heading = '{ court } ALT'`), plus one facts paragraph.
What happens: buildDocument prints the heading literally as `{ court } EARLIER` (twice, because `block()` prints the block heading and `partSection` may add one) / `{ court } INDEX`; `printedTexts` returns no item containing that text, `placeholder_left` is `pass`, and `canExport` is true. Probe5 output: `earlierHeading.printed = ['{ court } EARLIER','{ court } EARLIER']`, `pt = []`, `placeholder = pass`; `index_title.printed = ['{ court } INDEX']`, `placeholder = pass`.
What should happen: every heading the builder prints is read by the checks (the file's own comment says "every heading the file prints is matter text the checks read"), so `placeholder_left` blocks. Include `t.index.title` (when `printsIndex`), `parts.earlierProceedings` and `parts.alternativeRemedy` (when their parts print) and the `titleHeading` heading in printedTexts.
One-line fix: add those headings to the printedBlocks/heading list in printedTexts (or route all part headings through one iterated list of printed blocks).

### 2. MEDIUM: printedTexts returns a memo-of-parties heading that is not printed when no party has a name, so a placeholder in it blocks a download
File: packages/core/src/printedTexts.ts:385; compare packages/core/src/parts.ts:354-365 (`if (body.length === 0) return done([])`).
Input: petition with an empty party register, template `parts.memoOfParties.heading = '{ court } MEMO'`.
What happens: the builder prints no memo heading (body empty), but printedTexts returns `{ place: 'Template heading, line 1', text: '{ court } MEMO' }` and `placeholder_left` returns `block`. Probe5: `memoEmpty.printed = []`, `memoEmpty.pt` holds the heading, `placeholder = block`.
What should happen: the heading is returned only when the memo part really prints (a named party exists); otherwise no block.
One-line fix: add the same named-party condition used by parts.ts to the memoOfParties entry in printedBlocks.

### 3. MEDIUM: printedTexts returns party names for notices that never print a cause title or memo, so a placeholder-like name in a notice blocks the download
File: packages/core/src/printedTexts.ts:201-202 (`stayTitleNamesParties`) and :431.
Input: notice_tpa_106 with party name `Sender { name }`, valid subject/body, and the standard template (whose `parts.stayTitle` happens to contain `{{petitioners}}`/`{{respondents}}`/`{{parties}}`).
What happens: the notice prints no party name at all (probe: `printed = []`), yet `stayTitleNamesParties(template)` is true because it tests the template's stay title without asking whether this document has a `stay_title` slot; `printedTexts` returns the name and `placeholder_left` blocks. Probe3: `notice_party.pt` has row 1 name, `placeholder_left = block`.
What should happen: `stayTitleNamesParties` is read only for a document that holds a `stay_title` part (or `memo_of_parties`); a notice's unprinted names are not printed texts.
One-line fix: `stayTitleNamesParties(template) && holdsPart('stay_title')` at printedTexts.ts:431.

### 4. MEDIUM: printedTexts misses party description and address, which print in the memo of parties, so a placeholder there prints while the gate passes
File: packages/core/src/printedTexts.ts:426-436 (only `party.name` is returned); compare packages/core/src/parts.ts:76-77 and :224-227 (address and description print under each party in memo_of_parties).
Input: petition with petitioner `description: 'Resident of { place }'`.
What happens: the built memo of parties prints `Resident of { place }`; `printedTexts` has no entry for the description; `placeholder_left` is `pass`. Probe3: `party_description.printed = ['Resident of { place }']`, `pt = []`, `placeholder = pass`.
What should happen: address and description, where the memo prints them, are printed texts and checked (at least for memo_of_parties types where `causeTitle.partyLayout` is present).
One-line fix: in the party register loop, also push `party.address` and `party.description` when `holdsPart('memo_of_parties')` (with a fixed place label, never the matter text).

### 5. MEDIUM: a paragraph reference inside a template heading prints as its literal `{{para:...}}` and is passed by both checks
File: packages/core/src/buildDocument.ts:560-561 (heading is built without `referenced()`); packages/core/src/exportRefs.ts:72 (`SETTLED_PAIR` accepts para markers) and packages/core/src/exportGate.ts:354/refs_missing.
Input: petition with `template.sectionTitles.facts = '{{para:facts-1}} FACTS'` and facts paragraph id `facts-1`.
What happens: the built heading is the literal text `{{para:facts-1}} FACTS` (headings are never passed through refs); `refs_missing` passes because `labels.has('facts-1')` is true, and `placeholder_left` passes because leftoverPlaceholders treats the pair as settled. Probe3: `heading_ref.texts = ['{{para:facts-1}} FACTS']`, `refs = pass`, `placeholder = pass`.
What should happen: either resolve references in headings (if headings are meant to hold them) or report a settled marker in an unchecked place as a marker so it cannot print as braces.
One-line fix: treat a `{{para:...}}` pair found in a non-paragraph printed text (or in a heading) as `marker` in leftoverPlaceholders, or run `referencesOf` on headings.

### 6. MEDIUM: docAnswerFreeTexts does not hide a default answer that docAnswerLines now sends, nor an older interview answer for a question whose interviewKey is null
File: packages/core/src/docAnswers.ts:29-39 (`docAnswerLines` uses `question.defaultAnswer`) and :47-61 (`docAnswerFreeTexts` reads only stored docAnswers and interview entries for non-null `interviewKey`).
Input A: a definition with question `{ key: 'q1', label: 'Q1', interviewKey: null, defaultAnswer: 'Advocate Zorvan Quillfeather' }` and no saved answers. `docAnswerLines` returns `Q1: Advocate Zorvan Quillfeather` (it is sent), while `docAnswerFreeTexts` returns `[]` (the name is not given to withDocAnswerHidden / masking preview). Probe5 `defaultFree`: `lines` has the answer, `free = []`.
Input B: older stay draft with `interview: [{ key: 'filed_under', answer: 'Advocate Zorvan Quillfeather filed' }]` and no docAnswers. Stay's filed_under question has `interviewKey: null`; `filedUnderAnswer` still reads the interview fallback, but `docAnswerFreeTexts` returns `[]` (probe5 `stayInterviewFree.free = []`), so this free text is not hidden.
What should happen: every free text that is sent or read for a question is returned by docAnswerFreeTexts: include the default answer when the question is unanswered (and not cleared), and include interview entries whose key is the question key even when `interviewKey` is null.
One-line fix: in docAnswerFreeTexts also push `question.defaultAnswer` when `docAnswerOf(answers, question.key) === undefined` and push interview answers matching `question.interviewKey ?? question.key`.

### 7. MEDIUM: counterAffidavitCheck misses common Hindi forms of a stale paragraph mention and falsely warns for paragraphs of a notice
File: packages/core/src/counterAffidavitCheck.ts:19-31 (KEYWORD, OTHER_THING, PARAWISE_BEFORE) and :107-111 (part detection).
Inputs (counter affidavit with preliminary 1-2, para-wise 3-4, verification text):
- `पैरा-वार उत्तर के पैरा १ सही है।` (paragraph 1 of the para-wise reply; stale because para-wise has 3-4) -> warnings `[]` (missed). Same for `का`. The English equivalent warns.
- `अनुच्छेदों ९ सही हैं।` (oblique plural) -> `[]` (missed).
- `पैराग्राफ़ ९ सही है।` (nuqta spelling) -> `[]` (missed).
- `The contents of paragraph 9 of the notice are denied.` -> warns `Preliminary submissions: 1-2`, `Para-wise reply...` (false warning; `notice` is not in OTHER_THING). Hindi `नोटिस के अनुच्छेद ९ का खंडन...` also falsely warns because नोटिस is not in OTHER_DOCUMENT_BEFORE.
What should happen: the Hindi part qualifier with के/का/की is recognised as the para-wise/preliminary part, oblique plural अनुच्छेदों and the nuqta spelling पैराग्राफ़ are matched, and a paragraph of a notice is excluded like a plaint or writ petition.
One-line fix: allow optional `(?:के|का|की|में|से)?` before the keyword in PARAWISE_BEFORE/PRELIMINARY_BEFORE, add `अनुच्छेदों`/`पैराग्राफ़` to KEYWORD, and add `notices?|नोटिस` to OTHER_THING/OTHER_DOCUMENT_BEFORE.
Long-text timing checked: probe3 ran 200k-char hostile strings in 1-34 ms (no slow pattern found).

### 8. MEDIUM: a Hindi draft changes its side label language when one side has no named party
File: packages/core/src/parts.ts:164-182 (`presentRoles` is built from named parties only, then `sidesHindi` only tests those roles).
Input: first_appeal Hindi draft with only a respondent party named (no petitioner party), and misc_application Hindi draft with only a proforma respondent party named.
What happens: probe7 shows `first_appeal` with only a respondent prints `…प्रतिवादी(गण)` (Hindi), while the same type with both sides prints `Appellant`/`Respondent` in English; `misc_application` with only a proforma party prints `…प्रपत्र प्रतिवादी(गण)` (Hindi), while with both sides it prints `Applicant`/`Opposite party` in English. The absent side's English label (Appellant / Applicant / Opposite party) has no Hindi word, so it is not in `presentRoles` and the check passes; the present role's template fallback (`…Respondent(s)` / `…Proforma Respondent(s)`) does have a Hindi word.
What should happen: the language of all side labels of one type is decided by the type's own side labels, not by which sides happen to have a named party now. A type whose defined side label has no Hindi word stays wholly in English even when the other side is absent.
One-line fix: build `presentRoles` from the roles in `ctx.partyLabels` when it is defined (all sides of the type), not only from named parties (or from all three roles the template can print).

### 9. LOW: formatPaperDate Hindi words fallback loses Hindi month and Devanagari digits for a year below 1000
File: packages/core/src/paperChoices.ts:177-186.
Input: `formatPaperDate('0050-01-01', 'dmy_words', 'hi', 'devanagari')`.
What happens: returns `'1 January 50'` (English month, Latin digits, year leading zeros lost) because `dateInWords` returns null for `iso.startsWith('0')`, and the fallback uses the English month and does not apply `script`. dmy_dot returns `'०१.०१.५०'` (Devanagari, but year without leading zeros). `holdsWrittenDate('1 January 50', '0050-01-01')` is false.
What should happen: if the fallback is used, apply the numeral script and keep the stored four-digit year (and ideally a Hindi month), so the date the advocate typed is still matched.
One-line fix: in the dmy_words fallback, return `applyNumeralScript(`${day} ${MONTHS[month - 1]} ${String(year).padStart(4, '0')}`, script)` (or keep the Hindi month path for low years).

## Checked and found right

1. printedTexts vs buildDocument for all 19 definitions (probe2): every checked paragraph, heading of printed sections (except finding 1), case detail, filed-under line, cause-title answer, index annexure row, list-of-dates row and written answer matched the builder on a full valid draft; empty and invisible paragraphs were skipped by both (`hasVisibleText`); template section headings holding `{{ court }}` were caught and blocked.
2. refs_missing (probe3): stay -> petition facts paragraph (present and printing in the matter) is only a `warn`, not a block; a reference to a paragraph in a section the current document does not print (e.g. petition facts from a counter affidavit) is only a `warn`; a reference to a paragraph that only existed in an older non-in-force revision blocks, and that is consistent with the export (labels are read from `revisionInForce`, so the reference would print the blank); a target paragraph with only invisible text blocks.
3. Hindi drafts (probe2/probe4/probe7, plus existing hindiLabels/hindiDates expectations): all 19 types built with Hindi headings; mixed two-side pairs stay wholly English when any present side has no Hindi catalogue word; one-side and proforma cases print only the present side's label with the right number continuation (label language issue is finding 8); party label-by-count gives singular/plural in Hindi and English (`…याचिकाकर्ता` / `…याचिकाकर्तागण`); for all 19 Hindi documents every index row description matches the printed heading, every row's target bookmark exists in `doc.bookmarks`, bookmarks are unique and valid.
4. Dates (probe3): all 12 months x 3 styles x 2 languages x 2 numeral scripts round-trip through `holdsWrittenDate`; Hindi dmy_words prints Hindi month and Devanagari digits; both callers (`parts.ts` Date line, `buildDocument.ts` index cell) pass the draft language and draft numerals; `dates_not_printed` passes for a Hindi condonation draft with a Devanagari written date.
5. counterAffidavitCheck (probe3/probe6): correct English/Hindi verifications pass; stale single, range, list, Oxford comma, Devanagari digit, `to`/dash/`and`/`और`, para-wise and preliminary cases warn; wrong document types are left alone; a blank paragraph takes no number; hostile long texts are fast. Findings are the missed Hindi forms and notice false warning in finding 7.
6. docAnswers (probe5 + docAnswers.test.ts): `docAnswerLines` sends the default answer when unanswered, omits a cleared `''` answer, and omits empty answers; free text of stored text answers is returned. The gap is the default/interview free texts in finding 6.
7. English files of the 18 older types (probe4): built `CaseDocument` JSON with the same correct draft (parties, details, required answers, sections, annexures, interview) was byte-identical to origin/main for all 18 types.

## Checks run

- Nearest core test files (gateRefs, printedTexts.placeholders, counterAffidavitVerification, hindiLabels, docAnswers, paperChoices): 6 files, 72 tests passed.
- `npx tsc --noEmit -p packages/core/tsconfig.json`: 0 errors.
- `node scripts/privacy-check.mjs`: 0 findings.
- `git diff --stat` against the base shows only `reviews-n21/next2-core.md`.

## Not checked

- apps/web, apps/relay, i18n catalogue files and docs (outside the requested packages/core/src diff), and the new possibleNames.ts / hindiShusha.ts / backup.ts changes beyond reading the diff.
- Playwright/e2e and the full test suite; only probes and the nearest core tests were run.
- Real Word/PDF output (no Word, no PDF generation).
