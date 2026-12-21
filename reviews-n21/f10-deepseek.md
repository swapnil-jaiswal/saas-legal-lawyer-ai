Verdict: the visible-text and privacy changes work for the common cases, but three CONFIRMED gaps remain: the required Filed-under answer still accepts a zero-width-only value on every application, appeal and notice; the gate's invisible-character set misses several blank Unicode characters; and the builder still prints a heading and paragraph for a zero-width-only injunction section.

Findings

1. HIGH, CONFIRMED, packages/core/src/filedUnder.ts:23,32
Input: `{ docTypeId: 'misc_application', docAnswers: { filed_under: '\u200b' } }` (also `\u200c`, `\u200d`, `\u2060`, `\u00ad`, `\u180e`; same on injunction and every application, appeal and notice).
What happens: `filedUnderAnswer` returns `'\u200b'` (`String.trim()` does not remove zero-width marks), the gate item `filed_under_missing` is `pass`, `canExport` is `true`, and the document prints `UNDER \u200b`; the same check also passes for `misc_application`, `condonation_application`, appeals and notices because they all use `trimmedText`.
What should happen: a provision answer made only of zero-width or other invisible characters is no answer, so the gate blocks `filed_under_missing` and the builder prints the blank line, exactly as it does for `'   '`, NBSP, BOM and U+3000.
One-line fix: `const trimmedText = (v: unknown): string => (typeof v === 'string' && v.replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu, '').trim() !== '' ? v.trim() : '')`.

2. MEDIUM, CONFIRMED, packages/core/src/exportGate.ts:38-39
Input: required `court` or `suit_number` answer, or a paragraph of `prima_facie_case` / `balance_of_convenience` / `irreparable_injury`, set to any of `'\u034f'`, `'\u2800'`, `'\u3164'`, `'\ufe0f'`, `'\uffa0'`, `'\u115f'`.
What happens: `hasVisible` returns true because `\p{Cf}` does not include these invisible fillers/combining marks, so `required_answer_missing` is `pass` and the three-condition `sections_missing` is `pass` with `canExport: true`; they render as blanks in the filed file.
What should happen: all characters that render blank are stripped before the visibility test, the same as ZWSP, ZWNJ, ZWJ, U+2060, BOM, NBSP and soft hyphen.
One-line fix: `const INVISIBLE_MARKS = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;`.

3. MEDIUM, CONFIRMED, packages/core/src/buildDocument.ts:542-543 (same trim-only test at 191, 489, 806)
Input: injunction matter with `sections.urgency_and_ex_parte_relief` holding one paragraph `'\u200b'` and `docAnswers.ex_parte_ad_interim: false` (or absent); or `sections.brief_facts` holding one paragraph `'\u200b'`.
What happens: for the optional urgency section the gate reports `sections_missing: pass` and `canExport: true`, and the built document still contains the heading `Urgency and ex parte relief` and prints the `'\u200b'` paragraph; for `brief_facts` the gate only warns (`sections_missing: warn`, `canExport: true`) and the heading `Brief facts` and invisible paragraph still print. A spaces-only paragraph is omitted, so the builder and gate disagree on what empty means.
What should happen: a section whose revision holds no paragraph with a visible character prints neither its heading nor its paragraph, using the gate's visibility test; `sectionHasText`, verification and paragraph filtering should use the same shared test so the file and gate never disagree.
One-line fix: export `hasVisible` from core and use it in the `printOnlyWithText` test at line 543 (and the `p.text.trim()` paragraph filters at 150, 489, 191).

Checked and correct
- `applications.ts`: prayer and affidavit now have `blocksWhenEmpty`; all three conditions block on spaces, NBSP, BOM and common zero-width marks, and the ex parte true answer blocks when urgent reasons are absent/spaces/invisible. `brief_facts` correctly keeps the advisory warning only.
- Spaces and the listed zero-width characters (U+200B, U+200C, U+200D, U+2060, U+FEFF, U+00A0, U+3000, U+2009, U+2002, U+00AD) are rejected for the required Court and Suit number answers, and boolean answers are rejected for both. The same `hasVisible` test is used by `sectionsWithoutText`, `unclosedAffidavitTitles`, `verificationGaps` and `lacksBasis`.
- Real Hindi text containing ZWJ (`न्यायालय क्‍षेत्र...`, `यह आवश्यक क्‍षेत्र...`) passes the gate in Court, Suit number and section text, and is preserved through masking.
- No correct visible draft of any of the 19 definitions is newly blocked: a probe of every definition's visible sample with all required answers/sections filled gave identical gate items and `canExport` on `origin/l2/next` and this branch.
- Printed output of every other document type is unchanged: full `buildCaseDocument` JSON was byte-identical between refs for all 18 non-injunction definitions; the injunction differs only in the intended continuous labels 1-2-3-4-5 for the five body headings, with prayer and affidavit in their own groups.
- Provision default/edit/clear/retype: unset or missing `filed_under` returns and prints the default and passes; a saved edit prints instead and passes; clearing stores `''`, blocks `filed_under_missing`, prints `BLANK_DETAIL` and never restores the default; a saved text without Section 151 passes and prints as typed. Section 151 is not required, the question has the confirmed guidance in English and Hindi, and the default includes it.
- Plaintiff and Defendant are the definition's side labels and print in the cause title; no High Court heading or template court line prints for the injunction.
- Drafting requests for the seven new injunction sections all build through `buildDocRequest`; `application_affidavit` carries the five body sections as context. Through `withDocAnswerHidden`, the suit number, an unregistered party name and a phone-like number in answers are replaced by `[[PARTY_n]]` tokens in the outgoing body, the court answer stays in clear, and no personal text leaks; the Hindi ZWJ text survives masking. The raw request leaks the suit number only if the helper is bypassed; both `showPreview` and `confirmSend` apply it.
- Old drafts open: `parseMatterBody` succeeded on an injunction matter with `docAnswers` removed; save/reload keeps saved answers.
- English and Hindi messages and section/question/guidance catalogue entries exist; `messages.test.ts`, `filedUnder.hostile.test.ts` and `export_panel.test.ts` passed (34 tests), and the branch's three changed test files passed (53 tests).

Not checked
- Playwright/browser flows and phone layout (no port assigned in this read-only review).
- Word/PDF rendering beyond the `CaseDocument` block output (no Word run; XML/PDF printer layer not exercised).
- Full test suite (only the nearest and touched test files were run).
- Real user input beyond the listed Unicode probes; any other rare invisible Unicode category (e.g. unassigned or non-blank combining sequences) was not exhaustively enumerated.
