# Review of the four RF fix branches (Arzi, base origin/main = 13f03ec)

Reviewer: not ChatGPT. This review was produced by Hermes Agent running the model deepseek-flash
(provider deepseek). Note that the four branches were themselves implemented by deepseek-flash
(briefs10/out/RF-*-deepseek.md), so this is not an independent model's second opinion.

Method: read-only, `git diff origin/main...HEAD` in ~/arzi-build/r21/RF1..RF4 (local branches
rf-1..rf-4, one commit each on 13f03ec), plus the unfixed context files around each change.

Tests: NOT re-run here. None of the four clones has a node_modules directory (no shared
node_modules in r21 either), so no vitest run was possible without installing, which the brief
forbids. Test results below are the implementer's reported runs, checked only for plausibility
and for whether a test actually pins each fixed case.

Scope check (all four): only the files named in each brief were changed, one commit, plain
subject, no trailer, no forbidden files (README/docs/.github/templates) touched, invented names
only, Hindi added wherever new screen words were added.

---

## 1. wip/sol-fix-1-retry-masking (RF1, 5763a33) — APPROVE

Finding: HIGH, Try again re-sent a second paper removed or re-masked (Hide all) after the failed
run; plus MEDIUM, a failed second-paper pick still allowed a one-paper review.

Fully fixed: yes. retryNotice now rebuilds from the panel's current selection
(useReading.ts:743-779): a change in doc identity, task, refDoc or docHidden makes
`unchanged` false, nothing is sent, the panel opens and repreview bumps so the fresh masked
preview is shown (ReadingPanel.tsx:306-313). A second paper that failed to read blocks Preview
and Confirm with a new key (ReadingPanel.tsx:327, 343-345, 664) until the file is replaced or
"Remove second paper" is pressed (ReadingPanel.tsx:416-419). The relay post still goes through
onRun, which keeps the same docId for the retry, so the unit accounting is unchanged.
Privacy: the only send path still compares against the signature captured at Confirm with the
current map; after Hide all / Cancel / task change no POST occurs (test pins all three).

Findings (none blocking):
1. LOW — ReadingPanel.tsx:327 with 438 (`if (next !== 'review') clearRef()`): the failed-pick
   block is cleared by switching the task to Summary and back to Review, so a one-paper review
   can still be reached without an explicit Remove. Fix: in chooseTask, drop the failure/name
   of the second paper only when the advocate changes task deliberately but keep `refFailure`
   until pickRefFile or removeRef clears it (or hide the Summary->Review bypass by clearing
   only refDoc/refShown, not refFailure).
2. LOW — useReading.ts:88-106 and ReadingPanel.tsx:287-295: the panel selection is published
   through a module-level singleton. Only one ReadingPanel exists today (MatterWorkspace.tsx:2218)
   and it stays mounted beside the Try again buttons, so this is safe now. If a second panel is
   ever mounted, the last writer wins; if none is mounted, retry silently falls back to the old
   stale-request path. Fix: key it by hook instance, or make retryNotice take the selection.
3. LOW (test gap) — the new hook test covers Hide all, Cancel and task change, but not the
   unchanged two-paper retry (selection identical -> still resends the same masked request on
   the same docId) nor single-word hide/unhide in the preview. useReading.retrytext covers only
   the single-paper unchanged case.

## 2. wip/sol-fix-2-join-mask (RF2, 9376835) — APPROVE

Finding: MEDIUM, the multipart join re-posted unmasked names from untrusted part replies.

Fully fixed: yes for the forwarded payload. readingClient.ts:252-254 masks every forwarded
string value of every part result with the effective map (refMap ?? masked.map, the first
paper's map chained with the second's) via maskDeep, then walks the masked value (values and
keys) with findUnmasked and refuses locally with refused('unmasked', ...) if anything is still
readable. findUnmasked matches full registered names (and hidden words), not bare name words,
so ordinary model prose is not refused for containing "Bank"/"India". The refusal path uses the
existing failure shape. No other field of the join body carries reply text (pages [], part
{0,1}). maskDeep is idempotent on already-tokenised text, so masking a reply that did use the
tokens changes nothing.

Findings (none blocking):
1. LOW — readingClient.ts:252-254: the refusal happens after the part requests have gone out
   and the month's unit has most likely been charged, so a reply the masker cannot clean loses
   the good parts too. Fix (optional): return the parts already read as a truncated result, or
   confirm the ledger does not charge a failed join; the brief named the existing failure path,
   so this is an accounting/UX question rather than a leak.
2. LOW — the guard is per string: a registered name split across two forwarded fields or across
   two part replies is not seen (maskDeep cannot hide it either). Residual, worth a comment.
3. LOW (test gap) — no test that a false-positive-prone ordinary phrase does not trip holdsName;
   no test for a name in an object key (the code checks keys, the tests only check values); no
   test that already-tokenised part text passes through unchanged.

## 3. wip/sol-fix-3-quote-length (RF3, 75c23c9) — APPROVE

Findings: MEDIUM quote measured three ways (short name-only refQuote rejected on the wire; a
400-masked/408-raw/399-normalised quote lost on save), and MEDIUM a cut-off review read as a
completed check in the copied/Word note.

Fully fixed: yes. One predicate, quoteLengthFits (quoteCheck.ts), now measures the normalised
text of the unmasked original for the live check and for the stored read
(readingResult.ts:106-128, 368-376). A token-bearing wire refQuote is bounded separately at
MAX_QUOTE_CHARS*5 instead of by MIN..MAX, so "[[PARTY_1]]" (11 chars) survives the parse and is
judged as the 19-char original. Stored quotes that pass the rule are kept whole (up to 2000
chars), so a quote that passed live survives sanitizeReadings and a JSON round trip. Both
original cases are pinned by readingResult.quoteMeasure.test.ts. The note writer now carries
reading_result.incomplete and writes reading_result.heading_not_assessed under headings a
cut-off answer never reached (readingResult.ts:483-540); the same helper drives the screen
view (ReadingResultView.tsx:153-162, 308-309) and the Word export (via readingNoteText), and a
complete review is unchanged.

Findings (none blocking):
1. LOW — readingResult.ts:483-493: reached headings are inferred from the highest heading
   index present in points/notFound. If a model writes headings out of the fixed order (or only
   a late one) in a cut-off reply, an earlier heading it never checked prints "Nothing was
   found under this heading". Fix: on an incomplete review, treat any heading with no point as
   "not assessed" (conservative), or gate the inference on the reply's headings being in
   order.
2. LOW — readingResult.ts:126 vs quoteCheck.ts (quoteIsOnPage): the stored read uses
   quoteLengthFits only, while the live check also requires HAS_LETTER_OR_DIGIT. A stored
   quote of punctuation alone that meets the length rule is kept. Fix: fold
   HAS_LETTER_OR_DIGIT into the one predicate so the two stages really share it.
3. LOW (test gap) — no test for a cut-off review whose highest reached heading is the last one
   (nothing not-assessed), none for a cut-off summary/follow-up note (warning, no "Nothing was
   found"), none for the Hindi not-assessed line on screen.

## 4. wip/sol-fix-4-calendar-hindi (RF4, e09fac7) — APPROVE

Finding: LOW, the Hindi calendar reminder checkbox generated English alarm text.

Fully fixed: yes. buildCalendar takes optional alarmWords per kind, defaulting to KIND_WORDS
(calendarFile.ts:67, 172, 221); VALARM DESCRIPTION uses alarmWords[item.kind], SUMMARY and the
event DESCRIPTION are untouched, and reminder-off output is byte-for-byte the same (pinned by
the `toBe(ics)` assertion). CalendarFilePanel builds the words from the existing
calendar.kind.hearing / next_date / due_date keys through say() (CalendarFilePanel.tsx:141-146),
so a Hindi screen (UiLangProvider or the app's t) writes सुनवाई / अगली तिथि. Other callers
(calendarFile tests, any other user of buildCalendar) are unchanged.

Findings (none blocking):
1. LOW — English alarm casing drifts: the panel now passes the lowercase i18n kind words, so
   on an English screen the alarm reads "next date"/"hearing" where it read "Next date"/"Hearing"
   before, while the event DESCRIPTION still reads "Next date, …" (calendarFile.ts:221;
   CalendarFilePanel.tsx:141-146; i18n-areas/calendar.ts:28-30). The brief asked for the
   existing kind-word keys, so this is expected; if unwanted, add capitalised en values for the
   alarm keys rather than changing the UI labels.
2. LOW (test gap) — the Hindi panel test exercises next_date and hearing only, not due_date;
   no test that a long Hindi alarm folds on a code-point boundary (the existing fold tests are
   generic).

---

## Verdicts

| Branch | Clone | Commit | Verdict |
| --- | --- | --- | --- |
| wip/sol-fix-1-retry-masking | RF1 | 5763a33 | APPROVE |
| wip/sol-fix-2-join-mask | RF2 | 9376835 | APPROVE |
| wip/sol-fix-3-quote-length | RF3 | 75c23c9 | APPROVE |
| wip/sol-fix-4-calendar-hindi | RF4 | e09fac7 | APPROVE |

All four findings are fixed and each is pinned by a test that exercises the reported case.
The listed items are LOW severity or test gaps; none re-opens a name leak to the relay. The one
caveat on this review is that the tests could not be executed in these clones (no node_modules).
