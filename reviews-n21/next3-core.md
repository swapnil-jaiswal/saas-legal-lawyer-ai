# Review: l2/review3-core (printedTexts and related, diff 10299e72..5c866ab7)

Base reviewed: 5c866ab7 on l2/next-refresh. Read-only review; no source files changed.

## Findings (proved by running printedTexts/buildCaseDocument/exportGate at 10299e72 and 5c866ab7 on the same drafts)

### 1. A party address/description with a literal single-brace block now blocks a draft that exported before
- File:line: packages/core/src/printedTexts.ts:504-515 (new address/description loop), reported by exportGate placeholder_left.
- Input: a petition (default template) with a non-deponent respondent whose address is `House 5/12 {A}` (or `Ward {x}`), no other placeholder in the draft. Also reproduced with a 200-party register where each address held `Addr / 1 {x} 123`.
- Old behaviour (10299e72): printedTexts did not read party addresses/descriptions, so exportGate had no placeholder_left item and canExport was true.
- New behaviour (5c866ab7): printedTexts now returns the address at `Party register, row N, address`; leftoverPlaceholders matches `{A}` as SINGLE_PLACEHOLDER and exportGate blocks with `placeholder_left: Party register, row N, address: a placeholder is still in the text here.` For the 200-party draft the item also carries 150 identical per-row detail lines and canExport flips true -> false.
- What should happen: an address/description containing a literal brace (a block letter, a ward mark) is matter text, not an unresolved app placeholder; it should not stop the export. Double-brace tokens and citation markers should still be checked.
- One-line fix: give leftoverPlaceholders a `singleBraces: false` option and pass it for the party address/description entries in printedTexts (or exempt that itemId from the SINGLE_PLACEHOLDER branch).

Note on '/' numbers and line breaks in addresses: tested `C/o / 12 {A}`, `House 5/12, {`, `Line one\nLine two`, `123`, `{{para:facts-1}}`, `{ court }`, `{name}`. Lone `{`, `/`, numbers and embedded newlines do not warn; only a brace-word shape does. `{ court }` and `{name}` warn as the existing placeholder rule requires.

## What was checked and found right

- Ran the new tests on 5c866ab7: printedTexts.exact.test.ts (7), hindiLabels.test.ts, printedTexts.placeholders.test.ts, counterAffidavitVerification.test.ts, paperChoices.test.ts (65 total) all pass.
- Built a probe over all 19 document types x both shipped court templates x English and Hindi (205 scenarios), comparing printedTexts, built text and exportGate at 10299e72 and 5c866ab7:
  - No baseline draft of any of the 19 types, either template, either language, all parties/only petitioners/only respondents/no parties, became blocked or gained a gate item. All gates stayed empty and canExport true.
  - Injunction application (title heading, court/suit-number cause title, ex parte answer, all sections) matched built output and gate in both languages and both templates.
  - Older saved draft fallback (filed_under only in interview, no docAnswers) stayed exportable and identical.
  - Hindi side-label change: only respondent/proforma-variant Hindi appeals changed from mixed Hindi/English labels to all-English labels; that matches the intended type-level language rule (appeals have no printable Hindi word for Appellant; expected labels are English in hindiLabels.test.ts). Petitions/stays with multiple petitioners and proforma respondents, rejoinders and counter affidavits kept their Hindi labels. English output was byte-identical across all scenarios.
  - Counter affidavit verification warnings: the added Hindi forms and notice-list exclusions accept the corrected Hindi/English texts and still warn on stale numbers; no new false warning found for correct verifications.
  - Deponent signatures and affidavit openings for stay, application, rejoinder, counter and evidence affidavits: no block or warning changes; printedTexts heading/opening entries matched what buildDocument printed.
  - Edited stay title: removing the party-list line from the override no longer reads unprinted party names; adding it reads them; no false block for correct overrides.
  - Every text that disappeared from printedTexts old->new was checked against built output on the same draft and was genuinely not printed:
    * notice party names (notices print no parties) at notices, both templates and languages;
    * party names in an edited stay title with no party-list line;
    * `MEMO OF PARTIES` when there are no parties to print.
    No text that buildDocument still printed disappeared from the checks.
  - List-of-dates annexure labels and document-title/filed-under headings: new refsResolved=false entries match places the builder prints raw; filed_under for cause-title documents resolves references and stays allowed, for notices it blocks unresolved markers.
  - Long register: 200 parties (150 petitioners + 50 respondents, addresses with `/`, braces and numbers) completed printedTexts in 4 ms and printedTexts+build+gate in 33 ms (old 13/31 ms), so no speed problem; only the per-row detail duplication above.
  - Privacy check: `node scripts/privacy-check.mjs` reports 0 findings on the review tree.
